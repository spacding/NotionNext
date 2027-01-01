import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { runSync } from '../../lib/rixi-notes/sync-run.mjs'
const NOW=Date.parse('2027-01-01T01:00:00Z')
test('weekly sync keeps historical leases but does not re-run or consult expired one-time tasks', async()=>{
  let auth={ownerId:'42',accessToken:'test',expiresAt:NOW+86400000,lastAttempt:Date.parse('2026-12-25T01:00:00Z'),linkRefresh20261226Attempt:Date.parse('2026-12-26T16:09:23Z'),mediaBackfillAttempt:Date.parse('2026-12-26T05:13:00Z')}
  let timeline=0,snapshot
  const deps={readAuth:async()=>({value:auth,etag:'lease'}),saveAuth:async value=>{auth=value;return {etag:'lease'}},owner:async()=>({id:'42',profile:{name:'Sunmrc'}}),recent:async()=>{timeline++;return {data:[{id:'123',author_id:'42',created_at:'2026-12-07T00:00:00Z',text:'https://t.co/a https://t.co/b',entities:{urls:[{url:'https://t.co/a',expanded_url:'https://album.sunmrc.com/'},{url:'https://t.co/b',expanded_url:'https://x.com/sunmrcln0l/status/123/photo/1'}]}}],photos:false}},savePosts:async value=>{snapshot=value},now:()=>NOW,logger:{warn(){},info(){}}}
  assert.equal((await runSync(deps)).state,'synced')
  assert.equal((await runSync(deps)).state,'already-attempted')
  assert.equal(timeline,1)
  assert.equal(auth.linkRefresh20261226Attempt,Date.parse('2026-12-26T16:09:23Z'))
  assert.equal(snapshot.posts[0].links[0].href,'https://album.sunmrc.com/')
  assert.equal(snapshot.posts[0].links[1].media,true)
  assert.deepEqual(snapshot.profile,{name:'Sunmrc'})
})
test('weekly increment and distinct daily proof checks preserve retired routes; retired routes remain inert',()=>{
  const cfg=JSON.parse(fs.readFileSync(new URL('../../vercel.json',import.meta.url)))
  assert.deepEqual(cfg.crons,[{path:'/api/x-auth/sync',schedule:'0 1 * * 5'},{path:'/api/x-auth/archive-compliance-20270101',schedule:'0 8 1-2 1 *'},{path:'/api/x-auth/archive-compliance-status-20270101',schedule:'0 10 1-2 1 *'},{path:'/api/x-auth/archive-check-00',schedule:'0 0 * * *'},{path:'/api/x-auth/archive-check-06',schedule:'0 6 * * *'},{path:'/api/x-auth/archive-check-12',schedule:'0 12 * * *'},{path:'/api/x-auth/archive-check-18',schedule:'0 18 * * *'}])
  const route=fs.readFileSync(new URL('../../pages/api/x-auth/[action].js',import.meta.url),'utf8')
  const retire=route.indexOf("if (action === 'photo-backfill' || action === 'link-refresh-once-20261226')")
  assert.ok(retire>=0&&retire<route.indexOf("if (action === 'avatar')"))
  assert.match(route.slice(retire,retire+200),/res.status\(410\)/)
  assert.doesNotMatch(route,/X_MEDIA_BACKFILL_SECRET|linkRefreshAllowed|linkRefresh: true/)
  assert.match(route.slice(route.lastIndexOf("if (action === 'sync')")),/CRON_SECRET/)
})
