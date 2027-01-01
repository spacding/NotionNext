// One bounded production compliance job against already cached owner IDs.
// A separate no-overwrite claim ensures an uncertain submission never retries.
const validId=id=>typeof id==='string'&&/^[1-9][0-9]{0,18}$/.test(id)
export async function checkExistingPosts({readSnapshot,readJob,claim,saveJob,start,status,applyProof=async()=>{},now=Date.now,logger=console}){
  let job=await readJob()
  if(!job){
    const snapshot=await readSnapshot()
    const ids=[...new Set((snapshot?.value?.posts||[]).map(p=>p.id))]
    if(!ids.length||ids.length>25||ids.some(id=>!validId(id)))return {state:'no-valid-snapshot'}
    if(!await claim('start'))return {state:'already-attempted'}
    job=await start(ids)
    await saveJob(job)
    logger.info('[rixi-compliance-job] submitted',ids.length)
    return {state:'submitted',count:ids.length}
  }
  if(job.result){await applyProof(job.proof);return {state:'complete',...job.result}}
  if(!validId(job.jobId)||!Array.isArray(job.ids)||!job.ids.length||job.ids.length>25||
    job.ids.some(id=>!validId(id)))throw new Error('Invalid saved job')
  if(!await claim('poll-'+Math.floor(now()/3600000)))return {state:'already-polled'}
  const checked=await status(job)
  if(checked.state!=='complete'){
    logger.info('[rixi-compliance-job] pending')
    return {state:'pending'}
  }
  // Keep only verified ID/action pairs in the private receipt, then apply any
  // deletion or edit to the exact current rolling-snapshot revision.
  const proof=checked.proof
  const result={count:proof.ids.length,removed:proof.actions.filter(a=>a.action==='delete').length,
    edited:proof.actions.filter(a=>a.action==='rehydrate').length}
  await saveJob({...job,proof,result})
  await applyProof(proof)
  logger.info('[rixi-compliance-job] complete',result.count,result.removed,result.edited)
  return {state:'complete',...result}
}
