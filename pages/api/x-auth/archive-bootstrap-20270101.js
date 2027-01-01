import {get,put} from '@vercel/blob'
import {equal} from '../../../lib/rixi-notes/x-core.mjs'
import {active,activityEnabled,exchange,owner,readAuth,readPosts,saveAuth,archivePage} from '../../../lib/rixi-notes/x-server'
import {mirrorPhotos} from '../../../lib/rixi-notes/photo-server'
import {createArchiveStore} from '../../../lib/rixi-notes/archive-store.mjs'
import {runArchiveStep} from '../../../lib/rixi-notes/archive-run.mjs'
import {stageBootstrap} from '../../../lib/rixi-notes/archive-bootstrap.mjs'

const archive=createArchiveStore({get,put})
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Robots-Tag','noindex,nofollow')
  res.setHeader('Referrer-Policy','no-referrer')
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).end()}
  try{
    const production=active()&&Boolean(process.env.X_COMPLIANCE_BEARER)
    const authorized=Boolean(process.env.CRON_SECRET)&&equal(req.headers.authorization,'Bearer '+process.env.CRON_SECRET)
    const result=await stageBootstrap({
      production,authorized,readAuth,saveAuth,exchange,readArchive:archive.readArchive,
      readReceipt:async()=>{
        const r=await get('rixi/x-compliance-job-20270101.json',{access:'private',useCache:false})
        if(!r)return null
        if(r.statusCode!==200||!r.stream)throw new Error('Compliance receipt read failed')
        return new Response(r.stream).json()
      },
      runStep:async(state,budgetMills)=>runArchiveStep({
        ...archive,budgetMills,expectedOwnerId:state.ownerId,
        includeMedia:process.env.X_MEDIA_ENABLED==='1',includeActivity:activityEnabled(),
        verifyOwner:async()=>({...await owner(state.accessToken,{includeProfile:true}),protected:false}),
        fetchPage:query=>archivePage(state.accessToken,state.ownerId,query),
        mirrorPhotos:async(posts,raw,media,previous)=>{
          const current=await readPosts()
          return mirrorPhotos(posts,raw,media,{posts:[...(current?.value?.posts||[]),...(previous?.posts||[])]})
        }
      })
    })
    const {status,...body}=result
    if(status!==200)console.info('[rixi-archive-bootstrap] skipped',body.state)
    return res.status(status).json(body)
  }catch(err){
    const status=Number.isInteger(err?.status)?err.status:0
    console.warn('[rixi-archive-bootstrap] failed',status)
    return res.status(502).json({state:'failed',httpStatus:status})
  }
}
