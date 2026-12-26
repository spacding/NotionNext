import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { runSync, linkRefreshAllowed } from '../../lib/rixi-notes/sync-run.mjs'

const NOW = Date.parse('2026-12-26T15:45:00Z')
function fixture() {
  const calls = { reads:0, writes:0, timeline:0, logs:[], snapshot:null }
  let now = NOW
  let auth = { ownerId:'42', accessToken:'fixture', refreshToken:'fixture', expiresAt: NOW + 864000000, lastAttempt:Date.parse('2026-12-25T01:00:00Z') }
  const deps = {
    readAuth: async () => { calls.reads++; return {value:auth,etag:'lease-'+calls.writes} },
    saveAuth: async (value,etag) => { assert.equal(etag,'lease-'+calls.writes); auth=value; calls.writes++; return {etag:'lease-'+calls.writes} },
    exchange: async () => { throw Error('unexpected refresh') },
    owner: async () => '42',
    recent: async () => { calls.timeline++; return {data:[{id:'123',author_id:'42',created_at:'2026-12-07T00:00:00Z',text:'体验地址 https://t.co/a https://t.co/b',entities:{urls:[{url:'https://t.co/a',expanded_url:'https://album.sunmrc.com/'},{url:'https://t.co/b',expanded_url:'https://x.com/sunmrcln0l/status/123/photo/1'}]}}],photos:false,media:[]} },
    savePosts: async value => { calls.snapshot=value },
    now:()=>now,
    logger:{warn:(...args)=>calls.logs.push(args),info:(...args)=>calls.logs.push(args)}
  }
  return {deps,calls,get auth(){return auth},setNow:value=>{now=value}}
}
test('one-time link sync is separate from weekly lease and cannot repeat', async () => {
  const f=fixture()
  const prior=f.auth.lastAttempt
  assert.equal((await runSync(f.deps)).state,'already-attempted')
  assert.equal((await runSync(f.deps,{linkRefresh:true})).state,'synced')
  assert.equal(f.auth.lastAttempt,prior)
  assert.equal(f.auth.linkRefresh20261226Attempt,NOW)
  assert.equal((await runSync(f.deps,{linkRefresh:true})).state,'already-attempted')
  assert.equal(f.calls.timeline,1)
  assert.equal(f.calls.snapshot.posts[0].links[0].href,'https://album.sunmrc.com/')
  assert.ok(f.calls.snapshot.posts[0].links[1].media)
  assert.ok(f.calls.logs.some(log=>JSON.stringify(log)===JSON.stringify(['[rixi-x] public link coverage',1,1,0])))
  f.setNow(Date.parse('2027-01-01T01:00:00Z'))
  assert.equal((await runSync(f.deps)).state,'synced')
  assert.equal(f.calls.timeline,2)
})
test('expiry and conflicting operation are rejected before private state or paid API access', async () => {
  for(const time of ['2026-12-26T15:21:59Z','2026-12-26T17:00:00Z','2027-12-26T15:45:00Z']) {
    const f=fixture(); f.setNow(Date.parse(time))
    assert.equal(linkRefreshAllowed(Date.parse(time)),false)
    assert.equal((await runSync(f.deps,{linkRefresh:true})).state,'expired')
    assert.equal(f.calls.reads,0)
    assert.equal(f.calls.timeline,0)
  }
  const f=fixture()
  assert.equal((await runSync(f.deps,{linkRefresh:true,backfill:true})).state,'expired')
  assert.equal(f.calls.reads,0)
})
test('cron uses unique date-bound path, existing weekly cron unchanged, route requires CRON_SECRET', () => {
  const cfg=JSON.parse(fs.readFileSync(new URL('../../vercel.json',import.meta.url)))
  assert.deepEqual(cfg.crons,[{path:'/api/x-auth/sync',schedule:'0 1 * * 5'},{path:'/api/x-auth/link-refresh-once-20261226',schedule:'45 15 26 12 *'}])
  const route=fs.readFileSync(new URL('../../pages/api/x-auth/[action].js',import.meta.url),'utf8')
  const block=route.slice(route.indexOf("if (action === 'link-refresh-once-20261226') {"))
  assert.match(block,/CRON_SECRET/)
  assert.match(block,/linkRefreshAllowed\(Date.now\(\)\)/)
  assert.match(block,/sync\(\{ linkRefresh: true \}\)/)
})
