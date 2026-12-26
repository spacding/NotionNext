import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const file = fs.readFileSync(new URL('../../themes/xuhome/components/BlogItem.js', import.meta.url), 'utf8')
const source = file.slice(file.indexOf('function CoverPreview'), file.indexOf('function StandardBlogItem')) + file.slice(file.indexOf('export default function BlogItem'))

test('home cards use existing cover only and vary thumbnail width by viewport', () => {
  assert.match(source, /post.pageCoverThumbnail/)
  assert.match(source, /if \(!isHomeList\) return <StandardBlogItem/)
  assert.match(source, /\(thumbnail \|\| cover\) && <CoverPreview/)
  assert.match(source, /hidden shrink-0[^']*min-\[360px\]:block[^']*aspect-video/)
  assert.match(source, /loading='lazy'/)
  assert.match(source, /if \(cover && src !== cover\) setSrc\(cover\)/)
  assert.match(source, /flex-1 min-w-0/)
})
test('compact yellow category badge appears beside full date, with independent links', () => {
  assert.ok(source.indexOf('<time ') < source.indexOf('{post.category &&'))
  assert.ok(source.indexOf('{post.category &&') < source.indexOf('<h2 '))
  assert.match(source, /style=\{\{ fontSize: '0.8125rem', lineHeight: '1.2' \}\}/)
  assert.match(source, /bg-\[#fde68a\]/)
  assert.match(source, /absolute inset-0 z-10/)
  assert.match(source, /relative z-20 max-w-full/)
  assert.match(source, /date\?\.slice\(0, 10\)/)
})
