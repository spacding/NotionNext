import test from 'node:test'
import assert from 'node:assert/strict'
import {stageBootstrap,BOOTSTRAP_FROM,BOOTSTRAP_UNTIL,BOOTSTRAP_BUDGET} from '../../lib/rixi-notes/archive-bootstrap.mjs'
const make=()=>{let auth={ownerId:'99',accessToken:'token',expiresAt:BOOTSTRAP_UNTIL},count=0,lease=0
 const deps={production:true,authorized:true,now:()=>BOOTSTRAP_FROM+1,readReceipt:async()=>({jobId:'99',ids:['123']}),
   readArchive:async()=>null,readAuth:async()=>({value:auth,etag:'a'}),
   saveAuth:async(v,e)=>{assert.equal(e,'a');auth=v;lease++;return{etag:'b'}},
   exchange:async()=>{throw Error('no refresh')},runStep:async(s,b)=>{count++;assert.equal(s.ownerId,'99');assert.equal(b,BOOTSTRAP_BUDGET);return{state:'complete',posts:42}},
   logger:{info(){}}}
 return{deps,counts:()=>[count,lease],auth:()=>auth}}
test('single bounded owner bootstrap preserves existing leases',async()=>{
 const a=make(),old=1798770000000;a.auth().lastAttempt=old
 assert.equal((await stageBootstrap(a.deps)).posts,42)
 assert.equal((await stageBootstrap(a.deps)).state,'already-attempted')
 assert.deepEqual(a.counts(),[1,1]);assert.equal(a.auth().lastAttempt,old)
})
test('no read or claim on invalid production, authorization or window',async()=>{
 for(const flags of [{production:false},{authorized:false},{now:()=>BOOTSTRAP_UNTIL}]){
  const a=make();a.deps.readReceipt=async()=>{throw Error('no read')}
  const r=await stageBootstrap({...a.deps,...flags});assert.ok(r.status>=400);assert.deepEqual(a.counts(),[0,0])
 }
})
test('no paid call before real compliance receipt, or after archive already staged',async()=>{
 const a=make();assert.equal((await stageBootstrap({...a.deps,readReceipt:async()=>null})).state,'compliance-not-submitted')
 assert.equal((await stageBootstrap({...a.deps,readArchive:async()=>({value:{}})})).state,'already-staged')
 assert.deepEqual(a.counts(),[0,0])
})
test('failed paid step never repeats',async()=>{
 const a=make();await assert.rejects(stageBootstrap({...a.deps,runStep:async()=>{throw Error('failed')}}))
 assert.equal((await stageBootstrap(a.deps)).state,'already-attempted')
})
