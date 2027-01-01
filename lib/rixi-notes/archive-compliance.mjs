// Official Batch Compliance transport. Off by default; no token, job or paid
// request is made by importing this file. Pricing/access must be verified in
// the user's console before a production scheduler is enabled.
const ARCHIVE_LIMIT=3200
const isId=id=>typeof id==='string'&&/^[1-9][0-9]{0,18}$/.test(id)
const FIELDS='?compliance_job.fields=id,type,status,upload_url,download_url,created_at'
const ORIGIN='https://api.x.com'
const BASE='/2/compliance/jobs'
function jobUrl(value,jobId,operation) {
  let u
  try{u=new URL(value)}catch{throw new Error('Invalid compliance URL')}
  if (u.origin!==ORIGIN||u.username||u.password||u.hash||u.pathname!==BASE+'/'+jobId+'/'+operation||!u.searchParams.has('token'))
    throw new Error('Untrusted compliance URL')
  return u.toString()
}
function checkedIds(ids) {
  if(!Array.isArray(ids)||!ids.length||ids.length>ARCHIVE_LIMIT||ids.some(x=>!isId(x))||new Set(ids).size!==ids.length)
    throw new Error('Invalid compliance identifiers')
  return ids
}
export function parseComplianceResults(text, ids) {
  checkedIds(ids)
  if (typeof text!=='string'||Buffer.byteLength(text)>2*1024*1024) throw new Error('Invalid compliance result')
  const submitted=new Set(ids), records=[]
  for(const line of text.split(/\r?\n/).filter(x=>x.trim())){
    const r=JSON.parse(line)
    // X documents absence as clean only for a completed, successfully
    // downloaded job. An error record cannot be treated as a clean check.
    if (!submitted.has(r?.id)||r.error||!['delete','rehydrate','scrub_geo'].includes(r.action))
      throw new Error('Unverified compliance record')
    records.push({id:r.id,action:r.action})
  }
  return records
}
export function createComplianceClient({bearer,request=fetch,now=Date.now}) {
  if(typeof bearer!=='string'||!bearer) throw new Error('App bearer required')
  async function call(url,method,body,type) {
    const r=await request(url,{method,headers:{Authorization:'Bearer '+bearer,...(type?{'Content-Type':type}:{})},
      ...(body!==undefined?{body}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
    if(!r.ok){const e=new Error('Compliance request failed'); e.status=r.status;throw e}
    return r
  }
  async function start(ids) {
    checkedIds(ids)
    const startedAt=new Date(now()).toISOString()
    const {data,errors}=await(await call(ORIGIN+BASE+FIELDS,'POST',JSON.stringify({type:'tweets',name:'rixi-owner-history'}),'application/json')).json()
    if(errors?.length||!isId(data?.id)||data.type!=='tweets'||data.status!=='created') throw new Error('Unverified compliance job')
    // The response supplies the exact signed upload URL; no guessing or
    // redirects. Do not persist or log the signed URLs.
    const upload=jobUrl(data.upload_url,data.id,'upload')
    await call(upload,'PUT',ids.join('\n')+'\n','text/plain')
    return {jobId:data.id,ids:[...ids],checkedAt:startedAt}
  }
  async function status(job) {
    if(!isId(job?.jobId)) throw new Error('Invalid compliance job')
    checkedIds(job.ids)
    const {data,errors}=await(await call(ORIGIN+BASE+'/'+job.jobId+FIELDS,'GET')).json()
    if(errors?.length||data?.id!==job.jobId||data.type!=='tweets') throw new Error('Unverified compliance status')
    if(['in_progress','created'].includes(data.status)) return {state:'pending'}
    if(data.status!=='complete') throw new Error('Compliance job not complete')
    const download=jobUrl(data.download_url,job.jobId,'download')
    const result=await call(download,'GET')
    // Bound response bytes while reading, rather than loading an unbounded body.
    if(!result.body) throw new Error('Missing compliance body')
    const reader=result.body.getReader(),chunks=[]
    let size=0
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength
      if(size>2*1024*1024){await reader.cancel();throw new Error('Compliance result too large')}
      chunks.push(value)}}finally{reader.releaseLock()}
    const actions=parseComplianceResults(Buffer.concat(chunks,size).toString('utf8'),job.ids)
    // Use initiation time, not download time, for conservative 24h expiry.
    return {state:'complete',proof:{ids:job.ids,actions,checkedAt:job.checkedAt,completed:true}}
  }
  return {start,status}
}
