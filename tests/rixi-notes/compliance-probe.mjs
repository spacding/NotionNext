import test from 'node:test'
import assert from 'node:assert/strict'
import {runComplianceProbe,PROBE_FROM,PROBE_UNTIL,PROBE_URL} from '../../lib/rixi-notes/compliance-probe.mjs'
const quiet={info(){},warn(){}}
const base={production:true,authorized:true,bearer:'fixture-only',now:()=>PROBE_FROM,logger:quiet}
test('disabled, expired, unauthorized and unconfigured paths do not claim or read X',async()=>{
 let n=0
 const opts={...base,claim:async()=>{n++;return true},request:async()=>{n++;throw Error('unexpected')}}
 for(const extra of [{production:false},{authorized:false},{bearer:''},{now:()=>PROBE_UNTIL},{now:()=>PROBE_FROM-1}])await runComplianceProbe({...opts,...extra})
 assert.equal(n,0)
})
test('exact read-only endpoint, bounded response, and one-time claim',async()=>{
 let n=0,claimed=false
 const opts={...base,claim:async()=>{if(claimed)return false;claimed=true;return true},request:async(url,init)=>{
   n++;assert.equal(url,PROBE_URL);assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer fixture-only')
   return Response.json({data:[],meta:{result_count:0}})
 }}
 assert.equal((await runComplianceProbe(opts)).state,'allowed')
 assert.equal((await runComplianceProbe(opts)).state,'already-attempted')
 assert.equal(n,1)
})
test('403 and other errors are safely diagnosed without retry',async()=>{
 let n=0
 const opts={...base,claim:async()=>true,request:async()=>{n++;return new Response('Never log response body',{status:403})}}
 assert.deepEqual(await runComplianceProbe(opts),{state:'denied',status:200,httpStatus:403})
 assert.equal(n,1)
})
test('claim failure stops before X',async()=>{
 let n=0
 const r=await runComplianceProbe({...base,claim:async()=>{throw Error('CAS denied')},request:async()=>{n++}})
 assert.equal(n,0);assert.equal(r.state,'claim-failed')
})
test('unexpected successful response cannot masquerade as entitlement',async()=>{
 const r=await runComplianceProbe({...base,claim:async()=>true,request:async()=>Response.json({errors:[{detail:'private'}]})})
 assert.equal(r.state,'invalid-response')
})
