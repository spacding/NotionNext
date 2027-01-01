import test from 'node:test'
import assert from 'node:assert/strict'
import {createArchiveStore} from '../../lib/rixi-notes/archive-store.mjs'
import {withArchiveLease} from '../../lib/rixi-notes/archive-maintenance.mjs'
function mock({getTag='"a"',headTag='a'}={}){
  const calls=[]
  let data={version:1,bootstrapped:true,posts:[]}
  const get=async(path,opts)=>{calls.push(['get',opts]);return{statusCode:200,stream:new Response(JSON.stringify(data)).body,blob:{etag:getTag}}}
  const head=async()=>{calls.push(['head']);return{etag:headTag}}
  const put=async(path,body,opts)=>{calls.push(['put',opts]);assert.equal(opts.ifMatch,headTag);data=JSON.parse(body);return {etag:'b'}}
  return {calls,store:createArchiveStore({get,head,put})}
}
test('write reads identity, verifies strong match and uses canonical exact revision',async()=>{
  const {store,calls}=mock()
  const prev=await store.readArchiveForWrite()
  assert.equal(prev.etag,'a')
  await store.writeArchive({...prev.value,archiveLeaseUntil:1},prev.etag)
  assert.deepEqual(calls.map(c=>c[0]),['get','head','put'])
  assert.equal(calls[0][1].headers['accept-encoding'],'identity')
  assert.equal(calls[2][1].ifMatch,'a')
})
test('matching HEAD never substitutes a different revision',async()=>{
  const {store,calls}=mock({headTag:'b'})
  await assert.rejects(store.readArchiveForWrite(),/Archive revision mismatch/)
  assert.deepEqual(calls.map(c=>c[0]),['get','head'])
})
test('weak representation cannot authorize a write',async()=>{
  const {store,calls}=mock({getTag:'W/"a"'})
  await assert.rejects(store.readArchiveForWrite(),/Unverified archive revision/)
  assert.deepEqual(calls.map(c=>c[0]),['get'])
})
test('public reads keep the existing simple path',async()=>{
  const {store,calls}=mock()
  assert.equal((await store.readArchive()).etag,'"a"')
  assert.equal(calls.length,1);assert.equal(calls[0][1].headers,undefined)
})
test('an SDK error with name Error is classified safely by constructor or fixed text',async()=>{
  const logs=[]
  class BlobPreconditionFailedError extends Error { constructor(){super('Vercel Blob: Precondition failed: ETag mismatch.')} }
  await assert.rejects(withArchiveLease({readArchive:async()=>({value:{bootstrapped:true},etag:'a'}),writeArchive:async()=>{throw new BlobPreconditionFailedError()},logger:{warn:(...args)=>logs.push(args)}},()=>assert.fail('No X call')))
  assert.deepEqual(logs,[['[rixi-archive] stage failed','lease-acquire','blob-precondition-failed',0]])
})
