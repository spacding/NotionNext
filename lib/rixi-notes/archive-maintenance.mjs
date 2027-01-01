import {applyArchiveCompliance,isId} from './archive-core.mjs'
import {syncWeek} from './sync-policy.mjs'
export const WEEK_BUDGET_MILLS=250
const HOUR=3600000,LEASE=6*60*1000
// Emit only fixed stage/error identifiers; never log an error message,
// response body, bearer, private Blob URL, ETag or post ID.
const knownErrors=new Set(['BlobError','BlobPreconditionFailedError','BlobAccessError','BlobAccessDeniedError','BlobNotFoundError','BlobServiceNotAvailable','BlobServiceNotAvailableError','BlobOidcEnvironmentNotAllowedError','BlobContentTypeNotAllowedError','BlobPathnameMismatchError','BlobClientTokenExpiredError','BlobFileTooLargeError','BlobRequestAbortedError','BlobServiceRateLimited','BlobServiceRateLimitedError','BlobStoreNotFoundError','BlobStoreSuspendedError','BlobUnknownError','TypeError','SyntaxError','RangeError','AbortError','TimeoutError'])
const localErrors=new Map([
  ['Missing archive ETag','archive-etag-missing'],
  ['Uncertain archive write','archive-write-unconfirmed'],
  ['Archive storage unavailable','archive-storage-unavailable'],
  ['Invalid archive object','archive-invalid'],
  ['Archive too large','archive-too-large'],
  ['Missing archive precondition','archive-precondition-missing'],
  ['Unverified archive revision','archive-revision-unverified'],
  ['Archive revision mismatch','archive-revision-mismatch'],
  ['Vercel Blob: Precondition failed: ETag mismatch.','blob-precondition-failed'],
  ['Initial receipt unavailable','initial-receipt-unavailable'],
  ['Incomplete compliance proof','proof-incomplete'],
  ['Unknown compliance result','proof-invalid'],
  ['Missing compliance proof','legacy-proof-missing'],
  ['No rolling revision','legacy-revision-missing']
])
async function tracked(logger,stage,work){
  try{return await work()}
  catch(err){
    logger?.warn('[rixi-archive] stage failed',stage,localErrors.get(err?.message)||(knownErrors.has(err?.constructor?.name)?err.constructor.name:knownErrors.has(err?.name)?err.name:'unknown'),Number.isInteger(err?.status)?err.status:0)
    throw err
  }
}
// Serialize all archive writers using the exact Blob revision, not an
// unconditional write or a second independently refreshed OAuth token.
export async function withArchiveLease({readArchive,writeArchive,now=Date.now,logger=console},action){
  const saved=await tracked(logger,'archive-read',readArchive)
  if(!saved?.value?.bootstrapped)return {state:'not-ready'}
  if(!saved.etag)throw new Error('Missing archive ETag')
  const started=now()
  if(Number(saved.value.archiveLeaseUntil)>started)return {state:'busy'}
  let current={...saved.value,archiveLeaseUntil:started+LEASE}, etag=saved.etag
  async function save(next,stage='archive-save'){
    await tracked(logger,stage,async()=>{
      const out=await writeArchive(next,etag)
      if(!out?.etag)throw new Error('Uncertain archive write')
      current=next;etag=out.etag
    })
  }
  await save(current,'lease-acquire')
  try{return await action({get value(){return current},get etag(){return etag},save,now})}
  finally{
    try{await save({...current,archiveLeaseUntil:null},'lease-release')}catch{/* next invocation can recover after lease TTL */}
  }
}
async function loadOwner(deps,{weekly=false}={}){
  const saved=await deps.readAuth()
  if(!saved?.value||!saved.etag)throw new Error('Missing authorization')
  const started=deps.now(),old=saved.value
  if(weekly&&old.lastAttempt&&syncWeek(old.lastAttempt)===syncWeek(started))return null
  let state=weekly?{...old,lastAttempt:started}:old,etag=saved.etag
  if(weekly||state.expiresAt<started+120000){
    const claim=await deps.saveAuth(state,etag)
    if(!claim?.etag)throw new Error('Uncertain authorization claim')
    etag=claim.etag
    if(state.expiresAt<started+120000){
      state={...state,...await deps.exchange({grant_type:'refresh_token',refresh_token:state.refreshToken})}
      const refreshed=await deps.saveAuth(state,etag)
      if(!refreshed?.etag)throw new Error('Uncertain refreshed authorization')
    }
  }
  return state
}
export async function weeklyArchive(deps){
  const now=deps.now||Date.now
  return withArchiveLease({...deps,now},async ctx=>{
    const auth=await loadOwner({...deps,now},{weekly:true})
    if(!auth)return {state:'already-attempted'}
    try{
      const result=await deps.runStep(auth,WEEK_BUDGET_MILLS,ctx)
      deps.logger?.info('[rixi-archive] weekly',result.state,result.posts||0,result.staged||0,result.photoCount||0,result.estimatedUpperMills||0)
      return result
    }catch(err){
      // The same 24-hour per-record gate still applies after a transient
      // failure. Explicit owner mismatch clears visibility at verifyOwner.
      throw err
    }
  })
}
export async function maintainArchive(deps){
  const now=deps.now||Date.now,logger=deps.logger||console
  return withArchiveLease({...deps,now},async ctx=>{
    const started=now()
    // Check public owner visibility separately from weekly post reads.
    // Persist attempt before the call; never repeat a failed call every tick.
    const ownerAge=started-Date.parse(ctx.value.ownerVerifiedAt)
    if((!Number.isFinite(ownerAge)||ownerAge>=16*HOUR)&&(!ctx.value.lastOwnerAttempt||started-ctx.value.lastOwnerAttempt>=16*HOUR)){
      await ctx.save({...ctx.value,lastOwnerAttempt:started})
      try{
        const auth=await loadOwner({...deps,now})
        if(!auth||await deps.verifyOwner(auth)!==auth.ownerId)throw new Error('Owner mismatch')
        await ctx.save({...ctx.value,ownerVerifiedAt:new Date(started).toISOString()})
        logger.info('[rixi-archive] owner verified')
      }catch(err){
        await ctx.save({...ctx.value,ownerVerifiedAt:null})
        logger.warn('[rixi-archive] owner check failed',Number.isInteger(err?.status)?err.status:0)
        return {state:'owner-unverified'}
      }
    }
    if(!ctx.value.ownerVerifiedAt)return {state:'owner-unverified'}
    // The already-submitted, one-off initial job must finish before another
    // job of the same type can be created. Apply its proof once.
    if(!ctx.value.initialComplianceApplied){
      const receipt=await tracked(logger,'initial-receipt-read',deps.readInitial)
      if(!receipt?.result||receipt.proof?.completed!==true)return {state:'initial-check-pending'}
      const next=await tracked(logger,'initial-proof-validate',()=>applyArchiveCompliance(ctx.value,receipt.proof,started))
      await ctx.save({...next,initialComplianceApplied:true,legacyCleanupProof:receipt.proof},'initial-proof-save')
      await tracked(logger,'initial-legacy-cleanup',()=>deps.removeLegacy(receipt.proof))
      await tracked(logger,'initial-photo-cleanup',()=>deps.cleanup(next.posts.concat(next.pending?.posts||[])))
      await ctx.save({...ctx.value,legacyCleanupProof:null},'initial-cleanup-save')
      logger.info('[rixi-archive] initial proof applied',receipt.proof.ids.length)
    }
    if(ctx.value.legacyCleanupProof){
      await tracked(logger,'legacy-cleanup',()=>deps.removeLegacy(ctx.value.legacyCleanupProof))
      await tracked(logger,'photo-cleanup',()=>deps.cleanup(ctx.value.posts.concat(ctx.value.pending?.posts||[])))
      await ctx.save({...ctx.value,legacyCleanupProof:null})
    }
    if(ctx.value.complianceBlocked)return {state:'compliance-blocked'}
    const job=ctx.value.complianceJob
    if(job){
      if(ctx.value.lastCompliancePoll&&started-ctx.value.lastCompliancePoll<3*HOUR)return {state:'already-polled'}
      await ctx.save({...ctx.value,lastCompliancePoll:started})
      try{
        const result=await deps.compliance.status(job)
        if(result.state!=='complete'){
          logger.info('[rixi-archive] compliance pending')
          return {state:'pending'}
        }
        const next=applyArchiveCompliance(ctx.value,result.proof,now())
        const deleted=result.proof.actions.filter(a=>a.action==='delete').length
        const edited=result.proof.actions.filter(a=>a.action==='rehydrate').length
        // The completion receipt is written before any media cleanup.
        await ctx.save({...next,complianceJob:null,lastComplianceCompleted:now(),legacyCleanupProof:result.proof})
        await deps.removeLegacy(result.proof)
        await deps.cleanup(next.posts.concat(next.pending?.posts||[]))
        await ctx.save({...ctx.value,legacyCleanupProof:null})
        logger.info('[rixi-archive] compliance complete',result.proof.ids.length,deleted,edited)
        return {state:'compliance-complete',count:result.proof.ids.length,deleted,edited}
      }catch(err){
        if([400,401,402,403,404].includes(err?.status)||started-Date.parse(job.checkedAt)>36*HOUR)
          await ctx.save({...ctx.value,complianceBlocked:true})
        logger.warn('[rixi-archive] compliance poll failed',Number.isInteger(err?.status)?err.status:0)
        return {state:'compliance-poll-failed'}
      }
    }
    if(ctx.value.lastComplianceAttempt&&started-ctx.value.lastComplianceAttempt<16*HOUR)return {state:'not-due'}
    const ids=[...new Set([...ctx.value.posts,...(ctx.value.pending?.posts||[])].map(p=>p.id))]
    if(!ids.length)return {state:'empty'}
    if(ids.length>3200||ids.some(id=>!isId(id)))throw new Error('Invalid archive IDs')
    // Reserve a single attempt before creating the asynchronous job. No
    // immediate retry on uncertain or denied submission, no credit recharge.
    await ctx.save({...ctx.value,lastComplianceAttempt:started},'compliance-attempt-reserve')
    try{
      const pending=await deps.compliance.start(ids)
      await ctx.save({...ctx.value,complianceJob:pending,lastCompliancePoll:null})
      logger.info('[rixi-archive] compliance submitted',ids.length)
      return {state:'compliance-submitted',count:ids.length}
    }catch(err){
      if([400,401,402,403].includes(err?.status))await ctx.save({...ctx.value,complianceBlocked:true})
      logger.warn('[rixi-archive] compliance start failed',Number.isInteger(err?.status)?err.status:0)
      return {state:'compliance-start-failed'}
    }
  })
}


