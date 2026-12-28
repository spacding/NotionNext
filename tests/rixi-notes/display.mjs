import test from 'node:test'
import assert from 'node:assert/strict'
import { noteDisplayText, noteDisplayParts, normalizePostLinks, normalizePublicMetrics, metricText } from '../../lib/rixi-notes/note-display.mjs'
import { normalizePosts } from '../../lib/rixi-notes/x-core.mjs'
import fs from 'node:fs'

test('hide only confirmed own photo attachment, retain intentional experience link', () => {
  const post = {id:'123', text:'体验地址：https://t.co/article\nhttps://t.co/photo', attachments:{media_keys:['3_1']},
    entities:{urls:[{url:'https://t.co/article',expanded_url:'https://example.com/play'}, {url:'https://t.co/photo',expanded_url:'https://x.com/sunmrcln0l/status/123/photo/1',media_key:'3_1'}]}}
  const links = normalizePostLinks(post, post.text)
  const display = noteDisplayParts(post.text, links, post.id)
  assert.deepEqual(display, [{text:'体验地址：'}, {text:'https://example.com/play', href:'https://example.com/play'}])
  assert.equal(noteDisplayText(post.text, links, post.id), '体验地址：https://example.com/play')
  assert.ok(post.text.endsWith('https://t.co/photo'))
})
test('old snapshots without entities retain unknown shortlinks and direct external URLs', () => {
  const text = '新工具 https://example.com/a?x=1\n第二行 https://t.co/a。'
  assert.equal(noteDisplayText(text), text)
  assert.ok(noteDisplayParts(text).some(part => part.href === 'https://t.co/a'))
  assert.equal(noteDisplayText('www.example.com'), 'www.example.com')
})
test('remove only verified media, retain punctuation, other post photo links and ordinary formatting', () => {
  const links = [{url:'https://t.co/p', href:'https://x.com/sun/status/123/photo/1', media:true}]
  assert.equal(noteDisplayText('照片 https://t.co/p。\n下一行', links, '123'), '照片。\n下一行')
  assert.equal(noteDisplayText('https://x.com/sun/status/456/photo/1', [], '123'), 'https://x.com/sun/status/456/photo/1')
  assert.equal(noteDisplayText('日有升落\n\n潮有往复。'), '日有升落\n\n潮有往复。')
  assert.equal(noteDisplayText('  @Sunmrc #生活  '), '  @Sunmrc #生活  ')
  assert.equal(noteDisplayText(null),'')
})
test('unsafe expanded links are not clickable, ordinary shortlink remains safe', () => {
  const links = normalizePostLinks({id:'1',entities:{urls:[{url:'https://t.co/a',expanded_url:'javascript:alert(1)'}]}}, 'https://t.co/a')
  assert.deepEqual(noteDisplayParts('https://t.co/a',links), [{text:'https://t.co/a',href:'https://t.co/a'}])
})
test('public metrics distinguish zero from unavailable; only requested public counts are stored', () => {
  assert.deepEqual(normalizePublicMetrics({like_count:0,reply_count:5,bookmark_count:2,impression_count:100,retweet_count:8}),{likes:0,replies:5,bookmarks:2})
  assert.deepEqual(normalizePublicMetrics({like_count:-1,reply_count:'4',bookmark_count:undefined}),{})
  assert.equal(metricText(0),'0')
  assert.equal(metricText(undefined),'—')
  assert.equal(metricText(-1),'—')
})
test('normalization keeps approved original posts and their real link/metric summaries', () => {
  const p = {id:'123',author_id:'42',created_at:'2026-12-20T12:00:00Z',text:'link https://t.co/a',entities:{urls:[{url:'https://t.co/a',expanded_url:'https://example.com/'}]},public_metrics:{like_count:2,reply_count:0,bookmark_count:1,impression_count:100}}
  const [row] = normalizePosts([p,{...p,id:'124',author_id:'other'}], '42')
  assert.equal(row.id,'123')
  assert.equal(row.text,p.text)
  assert.deepEqual(row.metrics,{likes:2,replies:0,bookmarks:1})
  assert.deepEqual(row.links,[{url:'https://t.co/a',href:'https://example.com/'}])
})
test('metrics and entities use the same bounded timeline request and preview only examples', () => {
  const read = p => fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8')
  const server = read('lib/rixi-notes/x-server.js')
  assert.match(server, /max_results: String\(MAX_POSTS\), \.\.\.\(includeActivity \? \{\} : \{ exclude: 'retweets,replies' \}\)/)
  assert.match(server, /process.env.X_ACTIVITY_ENABLED === '1'/)
  assert.doesNotMatch(server, /expansions:\s*['"][^'"]*referenced_/)
  assert.match(server, /'tweet.fields': '[^']*public_metrics,entities'/)
  const page = read('pages/notes/index.js')
  assert.match(page, /fas fa-heart/)
  assert.match(page, /fas fa-comment/)
  assert.match(page, /fas fa-bookmark/)
  assert.match(page, /href=\{part.href\}/)
  assert.match(page, /metricText\(note.metrics\?\.\[key\]\)/)
  assert.match(page, /预览 · 内容为示例/)
  assert.match(page, /href=\{note.sourceUrl\}/)
})

test('author-confirmed legacy album post displays original address and hides its photo token now', () => {
  const raw = '体验地址： https://t.co/CP8npuJNIG https://t.co/uZBXWFj3Vs'
  assert.deepEqual(noteDisplayParts(raw, [], 'legacy-post', '2026-12-07'), [
    {text:'体验地址： '}, {text:'https://album.sunmrc.com/', href:'https://album.sunmrc.com/'}
  ])
  assert.equal(noteDisplayText(raw, [], 'legacy-post', '2026-12-07'), '体验地址： https://album.sunmrc.com/')
  assert.equal(noteDisplayText(raw, [], 'different-post', '2026-12-08'), raw)
  assert.equal(noteDisplayText('https://t.co/uZBXWFj3Vs', [], 'different-post', '2026-12-07'), 'https://t.co/uZBXWFj3Vs')
  assert.equal(noteDisplayText(raw + ' https://t.co/unclassified', [], 'legacy-post', '2026-12-07'), '体验地址： https://album.sunmrc.com/  https://t.co/unclassified')
  const refreshed = [{url:'https://t.co/CP8npuJNIG',href:'https://album.sunmrc.com/'}, {url:'https://t.co/uZBXWFj3Vs',href:'https://x.com/sunmrcln0l/status/123/photo/1',media:true}]
  assert.equal(noteDisplayText(raw, refreshed, '123', '2026-12-07'), '体验地址： https://album.sunmrc.com/')
})
