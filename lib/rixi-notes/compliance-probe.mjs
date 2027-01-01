// One-time, read-only control-plane probe. Never fetch a post or create a job.
// A private no-overwrite claim prevents duplicate billable attempts.
export const PROBE_FROM=Date.UTC(2027,0,1,7,25)
export const PROBE_UNTIL=Date.UTC(2027,0,1,12)
export const PROBE_URL='https://api.x.com/2/compliance/jobs?type=tweets&compliance_job.fields=id%2Cstatus%2Ctype'
export async function runComplianceProbe({production,authorized,bearer,claim,request=fetch,now=Date.now,logger=console}){
  const t=now()
  if(t<PROBE_FROM||t>=PROBE_UNTIL)return{state:'expired',status:410}
  if(!production)return{state:'disabled',status:404}
  if(!authorized)return{state:'unauthorized',status:401}
  if(typeof bearer!=='string'||!bearer)return{state:'not-configured',status:503}
  try{
    if(!await claim())return{state:'already-attempted',status:200}
  }catch{
    logger.warn('[rixi-compliance-probe] claim failed')
    return{state:'claim-failed',status:502}
  }
  try{
    const r=await request(PROBE_URL,{method:'GET',headers:{Authorization:'Bearer '+bearer},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)})
    // Do not print response bodies, signed URLs, credential values, or job IDs.
    const code=Number.isInteger(r?.status)?r.status:0
    if(!r?.ok){
      logger.info('[rixi-compliance-probe] list result denied',code)
      return {state:'denied',status:200,httpStatus:code}
    }
    // Success is an entitlement signal, not proof of permission to create jobs.
    if(code!==200||!r.body){logger.info('[rixi-compliance-probe] list result invalid',code);return{state:'invalid-response',status:502}}
    const reader=r.body.getReader()
    const chunks=[]
    let size=0
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();throw Error('Bound exceeded')}chunks.push(value)}}finally{reader.releaseLock()}
    const data=JSON.parse(Buffer.concat(chunks,size).toString('utf8'))
    if(data.errors?.length || !(Array.isArray(data.data)||data.meta?.result_count===0)){
      logger.info('[rixi-compliance-probe] list result invalid',code)
      return{state:'invalid-response',status:502}
    }
    logger.info('[rixi-compliance-probe] list result allowed',code)
    return{state:'allowed',status:200,httpStatus:code}
  }catch{
    logger.info('[rixi-compliance-probe] list result failed',0)
    return{state:'failed',status:502}
  }
}
