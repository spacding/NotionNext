import test from 'node:test'
import assert from 'node:assert/strict'
import {selectVisibleSnapshot} from '../../lib/rixi-notes/archive-visible.mjs'
import {maintainArchive,weeklyArchive,withArchiveLease,WEEK_BUDGET_MILLS} from '../../lib/rixi-notes/archive-maintenance.mjs'
import {visiblePhotoFromPosts} from '../../lib/rixi-notes/photo-core.mjs'
const NOW=Date.parse('2027-01-02T00:00:00Z'),H=3600000
const timestamp=n=>new Date(n).toISOString()
const post=(id,at=NOW)=>({id:String(id),date:'2027-01-01',createdAt:timestamp(NOW-H),text:'fixture '+id,verifiedAt:timestamp(at),photos:[{key:'3_'+id,src:'/api/x-auth/photo?key=3_'+id,contentType:'image/png'}]})
const archive=()=>({version:1,bootstrapped:true,posts:Array.from({length:101},(_,i)=>post(i+1)),highWater:'101',pending:null,rehydrateIds:[],syncedAt:timestamp(NOW),ownerVerifiedAt:timestamp(NOW)})
const proof=(ids,actions=[],at=NOW)=>({ids,actions,checkedAt:timestamp(at),completed:true})
test('public archive uses all 101 verified posts; no rolling fallback on expiry',()=>{
 const a=archive(),rolling={posts:[post(999)],syncedAt:timestamp(NOW)}
 const live=selectVisibleSnapshot(a,rolling,true,NOW)
 assert.equal(live.posts.length,101);assert.ok(live.archive)
 assert.equal(selectVisibleSnapshot(a,rolling,true,NOW+24*H),null)
 assert.equal(selectVisibleSnapshot(null,rolling,true,NOW).posts.length,1)
 assert.equal(live.posts[0].verifiedAt,undefined)
})
test('stale post or removed photo cannot be restored by an otherwise current archive',()=>{
 const a=archive();a.posts[0].verifiedAt=timestamp(NOW-24*H)
 const visible=selectVisibleSnapshot(a,null,true,NOW)
 assert.equal(visible.posts.length,100)
 assert.equal(visiblePhotoFromPosts(visible.posts,'3_1'),null)
 assert.ok(visiblePhotoFromPosts(visible.posts,'3_2'))
})
function fixture(){
 let a=archive(),tag=0,auth={ownerId:'99',accessToken:'token',expiresAt:NOW+100*H},started=NOW,
  submits=0,polls=0,owners=0,removed=[],cleanup=0
 const deps={now:()=>started,readArchive:async()=>({value:a,etag:String(tag)}),
  writeArchive:async(next,etag)=>{assert.equal(etag,String(tag));a=next;return{etag:String(++tag)}},
  readAuth:async()=>({value:auth,etag:'auth'}),saveAuth:async(next)=>{auth=next;return{etag:'auth'}},
  exchange:async()=>{throw Error('unexpected refresh')},verifyOwner:async()=>{owners++;return '99'},
  readInitial:async()=>({result:{count:1},proof:proof(['1'])}),
  compliance:{start:async(ids)=>{submits++;return{jobId:'42',ids,checkedAt:timestamp(started)}},status:async(j)=>{polls++;return{state:'complete',proof:proof(j.ids,[{id:'2',action:'delete'},{id:'3',action:'rehydrate'}],Date.parse(j.checkedAt))}}},
  removeLegacy:async(p)=>{removed.push(...p.actions.map(a=>a.id))},cleanup:async()=>{cleanup++},logger:{info(){},warn(){}}}
 return {deps,value:()=>a,auth:()=>auth,advance:n=>{started+=n},counts:()=>({submits,polls,owners,removed,cleanup})}
}
test('actual initial proof gates a single new job, completion removes deleted and stale edits',async()=>{
 const f=fixture()
 assert.equal((await maintainArchive(f.deps)).state,'compliance-submitted')
 assert.equal(f.value().initialComplianceApplied,true)
 assert.equal((await maintainArchive(f.deps)).state,'compliance-complete')
 assert.equal(f.value().posts.length,99);assert.deepEqual(f.value().rehydrateIds,['3'])
 assert.equal(f.counts().submits,1);assert.equal(f.counts().polls,1)
 assert.equal((await maintainArchive(f.deps)).state,'not-due')
 assert.equal(f.counts().submits,1)
 assert.deepEqual(f.counts().removed,['2','3']);assert.ok(f.counts().cleanup>=1)
})
test('initial incomplete job and held archive lease do not create another job',async()=>{
 const f=fixture();f.deps.readInitial=async()=>null
 assert.equal((await maintainArchive(f.deps)).state,'initial-check-pending')
 assert.equal(f.counts().submits,0)
 f.value().archiveLeaseUntil=NOW+H
 assert.equal((await withArchiveLease(f.deps,async()=>{throw Error('must not execute')})).state,'busy')
})
test('expired owner checked separately; if it fails, no archive visibility or content fetching',async()=>{
 const f=fixture();f.advance(18*H);f.deps.verifyOwner=async()=>{throw Error('owner unavailable')}
 assert.equal((await maintainArchive(f.deps)).state,'owner-unverified')
 assert.equal(f.value().ownerVerifiedAt,null);assert.equal(f.counts().submits,0)
 assert.equal(selectVisibleSnapshot(f.value(),null,true,NOW+18*H),null)
})
test('credit or permission denial blocks repeated batch submissions',async()=>{
 const f=fixture();f.deps.compliance.start=async()=>{const e=Error('denied');e.status=402;throw e}
 assert.equal((await maintainArchive(f.deps)).state,'compliance-start-failed')
 assert.equal(f.value().complianceBlocked,true)
 f.advance(18*H)
 assert.equal((await maintainArchive(f.deps)).state,'compliance-blocked')
})
test('weekly sync respects previous weekly attempt, bounded budget and one lease',async()=>{
 const f=fixture();let n=0
 f.deps.runStep=async(auth,budget,ctx)=>{n++;assert.equal(budget,WEEK_BUDGET_MILLS);assert.equal(auth.ownerId,'99');await ctx.save({...ctx.value,posts:[...ctx.value.posts,post(102)]});return {state:'complete',posts:102}}
 assert.equal((await weeklyArchive(f.deps)).posts,102)
 assert.equal((await weeklyArchive(f.deps)).state,'already-attempted')
 assert.equal(n,1);assert.equal(f.value().posts.length,102);assert.equal(f.value().archiveLeaseUntil,null)
})
