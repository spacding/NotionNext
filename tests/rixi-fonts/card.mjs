import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const read = p => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
const source = read('themes/xuhome/components/BlogItem.js')

test('all article-list cards share existing covers only on tablet and desktop', () => {
  assert.match(source, /post.pageCoverThumbnail/)
  assert.doesNotMatch(source, /StandardBlogItem|isHomeList/)
  assert.match(source, /\(thumbnail \|\| cover\) && <CoverPreview/)
  assert.match(source, /hidden shrink-0[^']*md:block[^']*aspect-video/)
  assert.match(source, /loading='lazy'/)
  assert.match(source, /if \(cover && src !== cover\) setSrc\(cover\)/)
  assert.match(source, /flex-1 min-w-0/)
  assert.match(read('themes/xuhome/components/BlogListPage.js'), /<BlogItem key=\{post.id\} post=\{post\}/)
  assert.match(read('themes/xuhome/components/BlogListScroll.js'), /<BlogItem key=\{p.id\} post=\{p\}/)
})
test('compact yellow category badge is below title and description, with independent links', () => {
  assert.ok(source.indexOf('<time ') < source.indexOf('<h2 '))
  assert.ok(source.indexOf('<h2 ') < source.indexOf('{post.category &&'))
  assert.ok(source.indexOf('{post.summary &&') < source.indexOf('{post.category &&'))
  assert.match(source, /style=\{\{ fontSize: '0.8125rem', lineHeight: '1.2' \}\}/)
  assert.match(source, /bg-\[#fde68a\]/)
  assert.match(source, /absolute inset-0 z-10/)
  assert.match(source, /relative z-20 max-w-full/)
  assert.match(source, /date\?\.slice\(0, 10\)/)
})
