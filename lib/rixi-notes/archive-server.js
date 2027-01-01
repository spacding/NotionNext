import {get,put,head} from '@vercel/blob'
import {activityEnabled,archivePage,exchange,owner,readAuth,readPosts,saveAuth} from './x-server'
import {mirrorPhotos,prunePhotos} from './photo-server'
import {createArchiveStore} from './archive-store.mjs'
import {createComplianceClient} from './archive-compliance.mjs'
import {runArchiveStep} from './archive-run.mjs'
import {weeklyArchive,maintainArchive} from './archive-maintenance.mjs'
import {selectVisibleSnapshot} from './archive-visible.mjs'

const archive=createArchiveStore({get,put,head})
export async function archiveReady(){return (await archive.readArchive())?.value?.bootstrapped===true}
export async function readVisibleSnapshot(){
  const saved=await archive.readArchive()
  // A storage error propagates; do not fall back to a stale rolling feed.
  if(process.env.X_COMPLIANCE_BEARER && !saved?.value?.bootstrapped)return null
  if(saved?.value?.bootstrapped&&!process.env.X_COMPLIANCE_BEARER)return null
  const rolling=saved?.value?.bootstrapped?null:(await readPosts())?.value
  return selectVisibleSnapshot(saved?.value,rolling,activityEnabled())
}
async function removeLegacy(proof){
  if(proof?.completed!==true)throw new Error('Missing compliance proof')
  const remove=new Set(proof.actions.filter(a=>a.action==='delete'||a.action==='rehydrate').map(a=>a.id))
  if(!remove.size)return
  const current=await readPosts()
  if(!current)return
  if(!current.etag)throw new Error('No rolling revision')
  const posts=current.value.posts.filter(p=>!remove.has(p.id))
  if(posts.length!==current.value.posts.length)await put('rixi/x-posts-v1.json',JSON.stringify({...current.value,posts}),{access:'private',addRandomSuffix:false,contentType:'application/json',cacheControlMaxAge:60,allowOverwrite:true,ifMatch:current.etag})
}
export async function incrementalSync(){
  return weeklyArchive({...archive,readArchive:archive.readArchiveForWrite,readAuth,saveAuth,exchange,
    runStep:async(state,budgetMills,ctx)=>runArchiveStep({
      readArchive:async()=>({value:ctx.value,etag:ctx.etag}),
      writeArchive:async(next,etag)=>{if(etag!==ctx.etag)throw Error('Stale lease');await ctx.save(next)},
      budgetMills,expectedOwnerId:state.ownerId,includeMedia:process.env.X_MEDIA_ENABLED==='1',includeActivity:activityEnabled(),
      verifyOwner:async()=>{
        try{const verified=await owner(state.accessToken,{includeProfile:true});if(verified.id!==state.ownerId)throw Error('Owner changed');return {...verified,protected:false}}
        catch(error){await ctx.save({...ctx.value,ownerVerifiedAt:null});throw error}
      },
      fetchPage:q=>archivePage(state.accessToken,state.ownerId,q),
      mirrorPhotos:(posts,raw,media,previous)=>mirrorPhotos(posts,raw,media,previous)
    }),logger:console})
}
export async function complianceTick(){
  return maintainArchive({...archive,readArchive:archive.readArchiveForWrite,readAuth,saveAuth,exchange,
    verifyOwner:state=>owner(state.accessToken),
    readInitial:async()=>{const r=await get('rixi/x-compliance-job-20270101.json',{access:'private',useCache:false});if(!r)return null;if(r.statusCode!==200||!r.stream)throw Error('Initial receipt unavailable');return new Response(r.stream).json()},
    compliance:createComplianceClient({bearer:process.env.X_COMPLIANCE_BEARER}),
    removeLegacy,
    cleanup:async(posts)=>{try{const rolling=await readPosts();await prunePhotos(posts.concat(rolling?.value?.posts||[]))}catch{console.warn('[rixi-archive] photo cleanup deferred')}},
    logger:console})
}

