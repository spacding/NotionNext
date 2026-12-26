import test from 'node:test'
import assert from 'node:assert/strict'
import { createSnapshotStore, snapshotDiagnostic, SnapshotFault } from '../../lib/rixi-notes/snapshot-store.mjs'
import { runSync } from '../../lib/rixi-notes/sync-run.mjs'
import { freshSnapshot, syncWeek } from '../../lib/rixi-notes/sync-policy.mjs'

const NOW = Date.parse('2026-12-27T01:00:00Z')
const OLD = { syncedAt: '2026-12-26T01:00:00Z', posts: [{ id: '1', text: 'previous' }] }
const NEXT = { syncedAt: new Date(NOW).toISOString(), posts: [{ id: '2', text: 'next' }] }
class BlobNotFoundError extends Error {}
class BlobPreconditionFailedError extends Error {}
class BlobAccessError extends Error {}
function fixture({ get, head, put } = {}) {
  const calls = []
  const store = createSnapshotStore({
    get: get || (async () => ({ statusCode: 200, stream: new Response(JSON.stringify(OLD)).body, blob: { etag: '"old"' } })),
    head: head || (async () => ({ etag: '"latest"' })),
    put: async (...args) => {
      calls.push(args)
      return put ? put(...args) : { etag: '"new"' }
    },
    isNotFound: err => err instanceof BlobNotFoundError
  })
  return { ...store, calls }
}
test('valid snapshot read; safely separate unreadable and malformed bodies', async () => {
  assert.deepEqual((await fixture().readPosts()).value, OLD)
  await assert.rejects(fixture({get: async () => { throw new BlobAccessError('sensitive information') }}).readPosts(),
    err => assert.deepEqual(snapshotDiagnostic(err), ['snapshot-read', 0, 'access']) === undefined && !err.message.includes('sensitive'))
  await assert.rejects(fixture({get: async () => ({statusCode: 200,stream: new Response('invalid JSON').body})}).readPosts(),
    err => assert.deepEqual(snapshotDiagnostic(err), ['snapshot-decode', 0, 'invalid-json']) === undefined)
  await assert.rejects(fixture({get: async () => ({statusCode: 503, stream:null})}).readPosts(),
    err => assert.deepEqual(snapshotDiagnostic(err), ['snapshot-read',503,'invalid-response']) === undefined)
  await assert.rejects(fixture({get: async () => ({statusCode: 200,stream: new Response('{}').body})}).readPosts(),
    err => assert.deepEqual(snapshotDiagnostic(err), ['snapshot-decode',0,'invalid-schema']) === undefined)
})
test('replace using authoritative head ETag, without downloading/parsing old data', async () => {
  const f = fixture({ get: async () => { throw Error('should not read old JSON') } })
  await f.savePosts(NEXT)
  assert.equal(f.calls.length, 1)
  const [path, body, opts] = f.calls[0]
  assert.equal(path,'rixi/x-posts-v1.json')
  assert.deepEqual(JSON.parse(body), NEXT)
  assert.equal(opts.ifMatch,'"latest"')
  assert.equal(opts.allowOverwrite,true)
  assert.equal(opts.access,'private')
  assert.equal(opts.addRandomSuffix,false)
})
test('missing blob creates without overwrite; unknown metadata errors and missing ETag never write', async () => {
  const empty = fixture({head: async () => { throw new BlobNotFoundError() }})
  await empty.savePosts(NEXT)
  assert.equal(empty.calls[0][2].allowOverwrite, undefined)
  assert.equal(empty.calls[0][2].ifMatch, undefined)
  const unavailable = fixture({head: async () => { throw new BlobAccessError() }})
  await assert.rejects(unavailable.savePosts(NEXT), err => assert.deepEqual(snapshotDiagnostic(err), ['snapshot-metadata',0,'access']) === undefined)
  assert.equal(unavailable.calls.length,0)
  const invalid = fixture({head: async () => ({})})
  await assert.rejects(invalid.savePosts(NEXT), err => assert.deepEqual(snapshotDiagnostic(err), ['snapshot-metadata',0,'missing-etag']) === undefined)
  assert.equal(invalid.calls.length,0)
})
test('ETag conflict never falls back to an unconditional overwrite', async () => {
  const f = fixture({put: async () => { throw new BlobPreconditionFailedError('secret URL') }})
  await assert.rejects(f.savePosts(NEXT), err => assert.deepEqual(snapshotDiagnostic(err), ['snapshot-write',0,'precondition']) === undefined && !err.message.includes('secret'))
  assert.equal(f.calls.length,1)
  assert.equal(f.calls[0][2].ifMatch,'"latest"')
})
function deps(overrides = {}) {
  const calls = { owner:0, recent:0, saves:[], prune:0, refresh:0, logs:[] }
  const result = { data:[{id:'2',author_id:'123',created_at:'2026-12-27T00:00:00Z',text:'public note'}], media:[], photos:false }
  const state = { ownerId:'123', accessToken:'fixture', refreshToken:'fixture', expiresAt:NOW+3600000 }
  const d = {
    readAuth: async () => ({value:state,etag:'auth'}),
    saveAuth: async () => ({etag:'new-auth'}),
    exchange: async () => { calls.refresh++; return {accessToken:'updated',refreshToken:'updated',expiresAt:NOW+3600000} },
    owner: async () => { calls.owner++; return '123' },
    recent: async () => { calls.recent++; return result },
    readPosts: async () => ({value:OLD}),
    savePosts: async value => { calls.saves.push(value) },
    mirrorPhotos: async posts => posts.map(p=>({...p,photos:[{key:'3_123'}]})),
    prunePhotos: async () => { calls.prune++ },
    now:()=>NOW,
    logger:{warn:(...args)=>calls.logs.push(args),info:(...args)=>calls.logs.push(args)},
    ...overrides
  }
  return {d,calls,result,state}
}
test('successful verified public timeline saves text/photo counts and prunes only after save', async () => {
  const f = deps()
  f.result.photos = true
  const r = await runSync(f.d)
  assert.deepEqual(r,{state:'synced',count:1,photoCount:1})
  assert.equal(f.calls.saves.length,1)
  assert.equal(f.calls.saves[0].posts[0].id,'2')
  assert.equal(f.calls.prune,1)
  assert.equal(f.calls.recent,1)
  assert.deepEqual(f.calls.logs.at(-1),['[rixi-x] sync result synced',1,1])
})
test('valid zero public timeline replaces previous snapshot, not mistaken for failure', async () => {
  const f = deps()
  f.result.data=[]
  assert.deepEqual(await runSync(f.d),{state:'synced',count:0,photoCount:0})
  assert.deepEqual(f.calls.saves,[{syncedAt:new Date(NOW).toISOString(),posts:[]}])
})
test('failure after verified public read leaves last good snapshot and skips photo pruning', async () => {
  const f = deps()
  f.result.photos=true
  const fault = new SnapshotFault('snapshot-write',new BlobPreconditionFailedError())
  f.d.savePosts = async value => { f.calls.saves.push(value); if (f.calls.saves.length===1) throw fault }
  await assert.rejects(runSync(f.d), err => err===fault)
  assert.equal(f.calls.saves.length,1)
  assert.equal(f.calls.saves[0].posts[0].id,'2')
  assert.equal(f.calls.recent,1)
  assert.equal(f.calls.prune,0)
  assert.deepEqual(f.calls.logs.at(-1),['[rixi-x] sync stage','snapshot-write',0,'precondition'])
})
test('old malformed snapshot skips reuse, still mirrors fresh verified photos and saves new snapshot', async () => {
  const f = deps()
  f.result.photos=true
  f.d.readPosts = async () => { throw new SnapshotFault('snapshot-decode',null,'invalid-json') }
  assert.equal((await runSync(f.d)).photoCount,1)
  assert.equal(f.calls.saves.length,1)
  assert.ok(f.calls.logs.some(x=>x.includes('snapshot-decode')))
})
test('verified account mismatch still hides the snapshot; failed hide preserves original error', async () => {
  const f = deps({owner:async()=> '456'})
  await assert.rejects(runSync(f.d),/Owner changed/)
  assert.deepEqual(f.calls.saves,[{syncedAt:null,posts:[]}])
  const original = new Error('Not the public owner account')
  const g = deps({owner:async()=>{throw original}, savePosts:async()=>{throw new SnapshotFault('snapshot-write',new BlobAccessError())}})
  await assert.rejects(runSync(g.d), err=>err===original)
  assert.ok(g.calls.logs.some(x=>x[0]==='[rixi-x] snapshot hide failed'))
})
test('timeline failure still hides ordinary snapshot; lease prevents another same-week X request', async () => {
  const f = deps({recent:async()=>{throw Error('X request failed')}})
  await assert.rejects(runSync(f.d),/X request failed/)
  assert.deepEqual(f.calls.saves,[{syncedAt:null,posts:[]}])
  const g = deps()
  g.state.lastAttempt=NOW-2*86400000
  assert.deepEqual(await runSync(g.d),{state:'already-attempted'})
  assert.equal(g.calls.owner,0)
  assert.equal(g.calls.recent,0)
})

test('weekly lease allows the next week, including a year boundary', async () => {
  const f = deps()
  f.state.lastAttempt=Date.parse('2026-12-25T01:00:00Z')
  f.d.now=()=>Date.parse('2027-01-01T01:00:00Z')
  assert.equal((await runSync(f.d)).state,'synced')
  assert.equal(f.calls.recent,1)
  assert.equal(syncWeek('2027-01-01T01:00:00Z'),syncWeek('2026-12-28T01:00:00Z'))
})
test('same weekly freshness gate for stored text and photographs', () => {
  assert.ok(freshSnapshot(OLD,Date.parse(OLD.syncedAt)+7*86400000))
  assert.ok(freshSnapshot(OLD,Date.parse(OLD.syncedAt)+8*86400000))
  assert.equal(freshSnapshot(OLD,Date.parse(OLD.syncedAt)+8*86400000+1),false)
  assert.equal(freshSnapshot({syncedAt:null,posts:[]},NOW),false)
  assert.equal(freshSnapshot(OLD,Date.parse(OLD.syncedAt)-1),false)
})

test('one regular timeline read saves public metrics and link metadata together with photos', async () => {
  const f = deps()
  f.result.photos = true
  f.result.data[0] = {...f.result.data[0], text:'public note https://t.co/example',
    public_metrics:{like_count:4,reply_count:0,bookmark_count:2},
    entities:{urls:[{url:'https://t.co/example',expanded_url:'https://example.com/'}]}}
  await runSync(f.d)
  assert.equal(f.calls.recent,1)
  const saved = f.calls.saves[0].posts[0]
  assert.deepEqual(saved.metrics,{likes:4,replies:0,bookmarks:2})
  assert.deepEqual(saved.links,[{url:'https://t.co/example',href:'https://example.com/'}])
  assert.equal(saved.photos.length,1)
  assert.ok(f.calls.logs.some(log => JSON.stringify(log) === JSON.stringify(['[rixi-x] public metric coverage',1,1,1])))
})
