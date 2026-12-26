import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { isRixiCatalog, publicationTime, selectLatestPublishedPosts } from '../../lib/rixi-latest-posts.mjs'

const post = (slug, date, extra = {}) => ({
  slug, type: 'Post', status: 'Published', publishDate: Date.parse(date), ...extra
})
test('newly released posts outrank freshly edited old posts, pinned order irrelevant', () => {
  const old = post('old', '2023-04-09', {lastEditedDate: '2026-12-26', sortOrder: 0})
  const newest = post('android', '2026-12-22', {lastEditedDate: '2026-12-22'})
  const next = post('365', '2026-01-22')
  const pages = [old, next, newest]
  assert.deepEqual(selectLatestPublishedPosts(pages, 2).map(p => p.slug), ['android', '365'])
  assert.deepEqual(pages.map(p => p.slug), ['old', '365', 'android'])
})
test('excluded drafts and standalone or scheduled-hidden pages', () => {
  const pages = [
    post('draft', '2027-01-01', {status:'Draft'}),
    post('hidden', '2027-01-01', {status:'Invisible'}),
    post('about', '2027-01-01', {type:'Page'}),
    post('', '2027-01-01'),
    post('published', '2026-12-22')
  ]
  assert.deepEqual(selectLatestPublishedPosts(pages, 5).map(p => p.slug), ['published'])
  assert.deepEqual(selectLatestPublishedPosts(pages, 0), [])
})
test('invalid published times use explicit date or creation date, never edit time', () => {
  assert.equal(publicationTime({publishDate:NaN,date:{start_date:'2026-12-22'}}), Date.parse('2026-12-22'))
  assert.equal(publicationTime({createdTime:'2024-01-01'}), Date.parse('2024-01-01'))
  assert.equal(publicationTime({lastEditedDate:'2026-12-26'}), -Infinity)
  assert.ok(isRixiCatalog('08643650-6a06-825e-93fb-012f7507b1e0'))
  assert.ok(!isRixiCatalog('other'))
})
test('cached site catalog is ranked again for Rixi, other sites retain upstream behavior', () => {
  const source = fs.readFileSync(new URL('../../lib/db/SiteDataApi.js', import.meta.url), 'utf8')
  assert.match(source, /!data.__notionDataUnavailable && isRixiCatalog\(pageId\) && Array.isArray\(data.allPages\)/)
  assert.match(source, /selectLatestPublishedPosts\(data.allPages/)
  assert.match(source, /isRixiSite\s*\? selectLatestPublishedPosts\(allPages, latestPostCount\)\s*: getLatestPosts/)
})
