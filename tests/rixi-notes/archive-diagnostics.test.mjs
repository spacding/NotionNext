import test from 'node:test'
import assert from 'node:assert/strict'
import {withArchiveLease,maintainArchive} from '../../lib/rixi-notes/archive-maintenance.mjs'
const now=()=>Date.parse('2027-01-01T12:00:00Z')
function fixture(){
  let value={bootstrapped:true,ownerVerifiedAt:'2027-01-01T09:00:00Z',posts:[]},etag='a'
  const logs=[]
  const logger={warn:(...args)=>logs.push(args),info:()=>{}}
  return {logs,logger,now,readArchive:async()=>({value,etag}),writeArchive:async(next,expected)=>{assert.equal(expected,etag);value=next;etag+='a';return {etag}},readInitial:async()=>null}
}
test('missing write confirmation logs precise stage without a retry',async()=>{
  const f=fixture();let called=0
  f.writeArchive=async()=>{called++;return {}}
  await assert.rejects(withArchiveLease(f,()=>assert.fail('must not call job')),/Uncertain archive write/)
  assert.equal(called,1)
  assert.deepEqual(f.logs,[['[rixi-archive] stage failed','lease-acquire','archive-write-unconfirmed',0]])
})
test('receipt failure logs safe error class, not sensitive message',async()=>{
  const f=fixture()
  f.readInitial=async()=>{throw Object.assign(new Error('secret'),{name:'BlobPreconditionFailedError'})}
  await assert.rejects(maintainArchive(f),/secret/)
  assert.deepEqual(f.logs,[['[rixi-archive] stage failed','initial-receipt-read','BlobPreconditionFailedError',0]])
  assert.equal((await f.readArchive()).value.archiveLeaseUntil,null)
})
test('normal pending state unchanged',async()=>{
  const f=fixture()
  assert.deepEqual(await maintainArchive(f),{state:'initial-check-pending'})
  assert.deepEqual(f.logs,[])
})
