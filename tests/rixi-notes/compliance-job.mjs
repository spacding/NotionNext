import test from 'node:test'
import assert from 'node:assert/strict'
import {checkExistingPosts} from '../../lib/rixi-notes/compliance-job-check.mjs'
import {createComplianceClient,parseComplianceResults} from '../../lib/rixi-notes/archive-compliance.mjs'
test('single submission, real stored job reused; completed proof retained',async()=>{
 let job=null,claimed=new Set(),started=0,polled=0
 const deps={readSnapshot:async()=>({value:{posts:[{id:'123'},{id:'456'}]}}),readJob:async()=>job,
  claim:async(k)=>{if(claimed.has(k))return false;claimed.add(k);return true},saveJob:async(j)=>{job=j},
  start:async(ids)=>{started++;return{jobId:'789',ids,checkedAt:'2027-01-01T08:00:00Z'}},
  status:async(j)=>{polled++;return{state:'complete',proof:{ids:j.ids,actions:[{id:'123',action:'delete'}],completed:true,checkedAt:j.checkedAt}}},
  logger:{info(){}},now:()=>1798790400000}
 assert.equal((await checkExistingPosts(deps)).state,'submitted')
 assert.equal((await checkExistingPosts(deps)).removed,1)
 assert.equal((await checkExistingPosts(deps)).state,'complete')
 assert.equal(started,1);assert.equal(polled,1)
})
test('no retry upon uncertain submission',async()=>{
 const claimed=new Set();let n=0
 const deps={readSnapshot:async()=>({value:{posts:[{id:'123'}]}}),readJob:async()=>null,
  claim:async(k)=>{if(claimed.has(k))return false;claimed.add(k);return true},saveJob:async()=>{},
  start:async()=>{n++;throw new Error('unknown result')},logger:{info(){}}}
 await assert.rejects(checkExistingPosts(deps))
 assert.equal((await checkExistingPosts(deps)).state,'already-attempted');assert.equal(n,1)
})
test('invalid snapshot makes no attempt',async()=>{
 assert.equal((await checkExistingPosts({readSnapshot:async()=>({value:{posts:[{id:'bad'}]}}),readJob:async()=>null,claim:async()=>{throw Error('must not claim')}})).state,'no-valid-snapshot')
})
test('official signed URL transport plus proof',async()=>{
 const requests=[];const job={id:'987',type:'tweets',status:'created',upload_url:'https://api.x.com/2/compliance/jobs/987/upload?token=t'}
 const client=createComplianceClient({bearer:'test',request:async(u,o)=>{requests.push([u,o.method]);if(o.method==='POST')return Response.json({data:job});if(o.method==='PUT')return Response.json({data:{}});if(u.includes('download?'))return new Response('{"id":"123","action":"delete"}\n');return Response.json({data:{...job,status:'complete',download_url:'https://api.x.com/2/compliance/jobs/987/download?token=t'}})}})
 const j=await client.start(['123']);const r=await client.status(j);assert.equal(r.proof.actions[0].action,'delete');assert.equal(requests.length,4)
})
test('foreign IDs and error results fail closed',()=>{
 assert.throws(()=>parseComplianceResults('{"id":"456","action":"delete"}',['123']))
 assert.throws(()=>parseComplianceResults('{"id":"123","error":"bad","action":"delete"}',['123']))
})
