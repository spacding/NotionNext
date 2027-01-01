import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyArchive, planArchive, collectArchivePages, commitArchiveStep, compareId, pageSize, applyArchiveCompliance, visibleArchivePosts } from '../../lib/rixi-notes/archive-core.mjs'
import { runArchiveStep } from '../../lib/rixi-notes/archive-run.mjs'
import { normalizePosts } from '../../lib/rixi-notes/x-core.mjs'
const NOW=Date.parse('2027-01-01T07:00:00Z'), OWNER='99', BASE=2100000000000000000n
const id=n=>(BASE+BigInt(n)).toString()
const post=(n,extra={})=>({id:id(n),author_id:OWNER,created_at:new Date(NOW-n*1000).toISOString(),text:'Fixture '+n,...extra})
const result=(first,last,next,extras={})=>({data:Array.from({length:first-last+1},(_,i)=>post(first-i)),meta:{result_count:first-last+1,...(next?{next_token:next}:{})},...extras})
const collect=(previous,fetchPage,extra={})=>collectArchivePages({ownerId:OWNER,plan:planArchive(previous),fetchPage,budgetMills:1500,now:()=>NOW,...extra})

test('Snowflake IDs are compared without floating point loss',()=>{
 assert.equal(compareId(id(2),id(1)),1)
 assert.equal(compareId('999','1000'),-1)
})
test('existing normalizer stays capped at 25; archive can explicitly expand',()=>{
 const data=result(40,1).data
 assert.equal(normalizePosts(data,OWNER).length,25)
 assert.equal(normalizePosts(data,OWNER,{limit:3200}).length,40)
 assert.throws(()=>normalizePosts(data,OWNER,{limit:4000}))
})
test('first complete pagination saves all 40 instead of latest 25',async()=>{
 const calls=[]
 const a=emptyArchive()
 const r=await collect(a,async q=>{calls.push(q);return q.paginationToken?result(15,1):result(40,16,'page2')})
 const b=commitArchiveStep(a,r,r.posts,NOW)
 assert.equal(b.posts.length,40)
 assert.equal(b.highWater,id(40))
 assert.equal(b.bootstrapped,true)
 assert.equal(calls.length,2)
 assert.equal(calls[1].paginationToken,'page2')
})
test('incomplete bootstrap preserves live history and resumes using oldest ID',async()=>{
 const a=emptyArchive()
 const r=await collect(a,async()=>result(50,26,'next'),{maxPages:1})
 const b=commitArchiveStep(a,r,r.posts,NOW)
 assert.equal(b.bootstrapped,false)
 assert.equal(b.highWater,null)
 assert.equal(b.posts.length,0)
 assert.equal(planArchive(b).untilId,id(26))
 const s=await collect(b,async q=>q.paginationToken?result(5,1):result(25,6,'next'))
 const c=commitArchiveStep(b,s,s.posts,NOW)
 assert.equal(c.posts.length,50)
 assert.equal(c.highWater,id(50))
})
test('incremental keeps existing 40 while fetching only newer data',async()=>{
 let a=emptyArchive();let r=await collect(a,async q=>q.paginationToken?result(15,1):result(40,16,'p'))
 a=commitArchiveStep(a,r,r.posts,NOW)
 r=await collect(a,async q=>{assert.equal(q.sinceId,id(40));return result(45,41)})
 const b=commitArchiveStep(a,r,r.posts,NOW)
 assert.equal(b.posts.length,45)
 assert.equal(b.highWater,id(45))
 assert.equal(b.pending,null)
})
test('partial incremental never advances committed checkpoint',async()=>{
 let a=emptyArchive();let r=await collect(a,async()=>result(5,1));a=commitArchiveStep(a,r,r.posts,NOW)
 r=await collect(a,async()=>result(40,16,'x'),{maxPages:1});let b=commitArchiveStep(a,r,r.posts,NOW)
 assert.equal(b.highWater,id(5));assert.equal(b.posts.length,5)
 assert.equal(planArchive(b).sinceId,id(5));assert.equal(planArchive(b).untilId,id(16))
 r=await collect(b,async()=>result(15,6)); const c=commitArchiveStep(b,r,r.posts,NOW)
 assert.equal(c.posts.length,40);assert.equal(c.highWater,id(40))
})
test('no new posts is a complete, non-destructive increment',async()=>{
 let a=emptyArchive();let r=await collect(a,async()=>result(5,1));a=commitArchiveStep(a,r,r.posts,NOW)
 r=await collect(a,async()=>({data:[],meta:{result_count:0}}))
 const b=commitArchiveStep(a,r,r.posts,NOW);assert.equal(b.posts.length,5);assert.equal(b.highWater,a.highWater)
})
test('a 24h compliant proof is distinct from weekly checkpoint',async()=>{
 let a=emptyArchive();let r=await collect(a,async()=>result(5,1));a=commitArchiveStep(a,r,r.posts,NOW)
 assert.equal(visibleArchivePosts(a,new Date(NOW).toISOString(),NOW).length,5)
 const later=NOW+86400001
 assert.equal(visibleArchivePosts({...a,syncedAt:new Date(later).toISOString()},new Date(later).toISOString(),later).length,0)
 a=applyArchiveCompliance(a,{ids:[id(1),id(2),id(3),id(4)],actions:[{id:id(2),action:'delete'},{id:id(3),action:'rehydrate'}],checkedAt:new Date(later).toISOString(),completed:true},later)
 assert.deepEqual(visibleArchivePosts(a,new Date(later).toISOString(),later).map(x=>x.id),[id(4),id(1)])
 assert.throws(()=>applyArchiveCompliance(a,{ids:[id(1)],actions:[],checkedAt:new Date(later).toISOString(),completed:false},later))
 assert.equal(visibleArchivePosts(a,null,later).length,0)
})
test('own account restrictions and third-party content fail closed',async()=>{
 const a=emptyArchive()
 const data=[post(4,{withheld:{country_codes:['XX']}}),post(3,{community_id:'12'}),post(2,{referenced_tweets:[{type:'retweeted',id:id(999)}],text:'RT @example: not our body'}),post(1)]
 const r=await collect(a,async()=>({data,meta:{result_count:4}}))
 assert.equal(r.posts.length,2);assert.equal(r.posts.find(x=>x.kind==='repost').text,'')
 assert.equal(commitArchiveStep(a,r,r.posts,NOW).highWater,id(4))
 await assert.rejects(()=>collect(a,async()=>({data:[post(1,{author_id:'33'})],meta:{result_count:1}})))
})
test('budget is estimated conservatively and no calls when insufficient',async()=>{
 assert.equal(pageSize(124,true),0);assert.equal(pageSize(125,true),5)
 let calls=0
 const r=await collect(emptyArchive(),async()=>{calls++;throw Error('unexpected')},{budgetMills:124})
 assert.equal(calls,0);assert.equal(r.complete,false)
})
test('invalid continuation, duplicate, partial page and status errors cannot advance',async()=>{
 for(const fetchPage of [
  async()=>({data:[],meta:{result_count:0,next_token:'bad'}}),
  async()=>({data:[post(1),post(1)],meta:{result_count:2}}),
  async()=>({data:[post(1)],meta:{result_count:1},partial:true}),
  async()=>{throw Error('429')}]) await assert.rejects(()=>collect(emptyArchive(),fetchPage))
})
test('storage CAS and public owner checks precede archive commit; no normal snapshot writes',async()=>{
 let writes=0,fetches=0
 const saved=emptyArchive()
 const opts={readArchive:async()=>({value:saved,etag:'read-revision'}),writeArchive:async(v,etag)=>{writes++;assert.equal(etag,'read-revision');assert.equal(v.posts.length,5)},verifyOwner:async()=>({id:OWNER,protected:false}),fetchPage:async()=>{fetches++;return result(5,1)},mirrorPhotos:async(p)=>p,budgetMills:500,expectedOwnerId:OWNER,now:()=>NOW}
 const r=await runArchiveStep(opts);assert.equal(r.state,'complete');assert.equal(writes,1)
 await assert.rejects(()=>runArchiveStep({...opts,verifyOwner:async()=>({id:OWNER,protected:true})}))
 assert.equal(fetches,1);assert.equal(writes,1)
 await assert.rejects(()=>runArchiveStep({...opts,writeArchive:async()=>{throw Error('CAS conflict')}}))
 assert.deepEqual(saved,emptyArchive())
})

import { createArchiveStore } from '../../lib/rixi-notes/archive-store.mjs'
import { createComplianceClient, parseComplianceResults } from '../../lib/rixi-notes/archive-compliance.mjs'
test('archive storage uses a distinct key and exact CAS',async()=>{
 const a=emptyArchive();let options
 const store=createArchiveStore({get:async(path)=>{assert.equal(path,'rixi/x-archive-v1.json');return {statusCode:200,blob:{etag:'old'},stream:new Response(JSON.stringify(a)).body}},
   put:async(path,body,o)=>{assert.equal(path,'rixi/x-archive-v1.json');assert.deepEqual(JSON.parse(body),a);options=o}})
 const saved=await store.readArchive();await store.writeArchive(saved.value,saved.etag)
 assert.equal(options.ifMatch,'old');assert.equal(options.access,'private')
})
test('compliance requests are exact X URLs and signed upload/download never redirected',async()=>{
 const calls=[],jobId='123',ids=[id(1),id(2)]
 const request=async(url,opt)=>{
  calls.push([url,opt.method]);assert.equal(opt.redirect,'error');assert.equal(opt.headers.Authorization,'Bearer fixture-only')
  if(opt.method==='POST')return Response.json({data:{id:jobId,type:'tweets',status:'created',upload_url:'https://api.x.com/2/compliance/jobs/123/upload?token=fixture'}})
  if(opt.method==='PUT'){assert.equal(opt.body,ids.join('\n')+'\n');return new Response('')}
  if(new URL(url).pathname==='/2/compliance/jobs/123' && new URL(url).searchParams.has('compliance_job.fields'))return Response.json({data:{id:jobId,type:'tweets',status:'complete',download_url:'https://api.x.com/2/compliance/jobs/123/download?token=fixture'}})
  return new Response(JSON.stringify({id:ids[0],action:'delete'})+'\n')
 }
 const c=createComplianceClient({bearer:'fixture-only',request,now:()=>NOW});const job=await c.start(ids)
 const r=await c.status(job);assert.equal(r.state,'complete');assert.deepEqual(r.proof.actions,[{id:ids[0],action:'delete'}])
 assert.equal(calls.length,4);assert.deepEqual(Object.keys(job).sort(),['checkedAt','ids','jobId'])
})
test('compliance rejects untrusted signed URLs, unknown IDs and error records',async()=>{
 const ids=[id(1)]
 const c=createComplianceClient({bearer:'fixture-only',request:async()=>Response.json({data:{id:'123',type:'tweets',status:'created',upload_url:'https://evil.invalid/2/compliance/jobs/123/upload?token=fixture'}})})
 await assert.rejects(()=>c.start(ids))
 assert.throws(()=>parseComplianceResults(JSON.stringify({id:id(2),action:'delete'}),ids))
 assert.throws(()=>parseComplianceResults(JSON.stringify({id:id(1),error:'invalid_id'}),ids))
})

test('follower-scoped content is never staged by archive collection',async()=>{const r=await collect(emptyArchive(),async()=>({data:[post(1,{scopes:{followers:true}})],meta:{result_count:1}}));assert.equal(r.posts.length,0);assert.equal(r.observedIds.length,1)})
