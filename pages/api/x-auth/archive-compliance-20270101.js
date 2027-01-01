import {get,put} from '@vercel/blob'
import {equal} from '../../../lib/rixi-notes/x-core.mjs'
import {active,readPosts} from '../../../lib/rixi-notes/x-server'
import {createComplianceClient} from '../../../lib/rixi-notes/archive-compliance.mjs'
import {checkExistingPosts} from '../../../lib/rixi-notes/compliance-job-check.mjs'

const PREFIX='rixi/x-compliance-job-20270101'
const opts={access:'private',addRandomSuffix:false,contentType:'application/json',cacheControlMaxAge:60}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Robots-Tag','noindex,nofollow')
  res.setHeader('Referrer-Policy','no-referrer')
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).end()}
  const now=Date.now()
  if(now<Date.parse('2027-01-01T07:55:00Z')||now>=Date.parse('2027-01-03T08:00:00Z'))return res.status(410).json({state:'expired'})
  if(!active()||!process.env.X_COMPLIANCE_BEARER)return res.status(503).json({state:'disabled'})
  if(!process.env.CRON_SECRET||!equal(req.headers.authorization,'Bearer '+process.env.CRON_SECRET))return res.status(401).end()
  let etag=null
  try{
    const client=createComplianceClient({bearer:process.env.X_COMPLIANCE_BEARER})
    const result=await checkExistingPosts({
      readSnapshot:readPosts,
      readJob:async()=>{
        const r=await get(PREFIX+'.json',{access:'private',useCache:false})
        if(!r)return null
        if(r.statusCode!==200||!r.stream||!r.blob?.etag)throw new Error('Job read failed')
        etag=r.blob.etag
        return new Response(r.stream).json()
      },
      claim:async(key)=>{
        try{await put(PREFIX+'/'+key+'.json',JSON.stringify({at:now}),{...opts,allowOverwrite:false});return true}
        catch(err){if(err?.name==='BlobAlreadyExistsError'||err?.constructor?.name==='BlobAlreadyExistsError')return false;throw err}
      },
      saveJob:async(job)=>put(PREFIX+'.json',JSON.stringify(job),{...opts,...(etag?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false})}),
      applyProof:async(proof)=>{
        if(proof?.completed!==true||!Array.isArray(proof.actions))throw new Error('Invalid proof')
        const removed=new Set(proof.actions.filter(a=>a.action==='delete'||a.action==='rehydrate').map(a=>a.id))
        if(!removed.size)return
        const current=await readPosts()
        if(!current||!current.etag)throw new Error('Missing snapshot revision')
        const posts=current.value.posts.filter(p=>!removed.has(p.id))
        if(posts.length===current.value.posts.length)return
        await put('rixi/x-posts-v1.json',JSON.stringify({...current.value,posts}),{...opts,allowOverwrite:true,ifMatch:current.etag})
      },
      start:client.start,status:client.status,now:()=>now
    })
    return res.status(200).json(result)
  }catch(err){
    console.warn('[rixi-compliance-job] failed',Number.isInteger(err?.status)?err.status:0)
    return res.status(502).json({state:'failed',httpStatus:Number.isInteger(err?.status)?err.status:0})
  }
}
