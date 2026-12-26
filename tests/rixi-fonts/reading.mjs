import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../..', import.meta.url))
const read = p => fs.readFileSync(path.join(root, p), 'utf8')
const css = read('styles/rixi-reading.css')

test('reading font files are local WOFF2, all Zhuque codepoints covered once', () => {
  const faces = [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)]
  assert.equal(faces.length, 7)
  const zh = new Set()
  for (const [, face] of faces) {
    const asset = face.match(/url\('([^']+)'\)/)?.[1]
    assert.ok(asset?.startsWith('/fonts/rixi/v1/'))
    assert.equal(fs.readFileSync(path.join(root, 'public', asset)).subarray(0,4).toString(), 'wOF2')
    assert.match(face, /font-display: swap/)
    if (face.includes('Rixi Zhuque Fangsong')) {
      for (const range of face.match(/unicode-range: (.*);/)[1].split(', ')) {
        const [first,last=first] = range.replace('U+','').split('-').map(x=>parseInt(x,16))
        for(let p=first;p<=last;p++) {
          assert.ok(!zh.has(p), 'duplicate codepoint '+p)
          zh.add(p)
        }
      }
    } else assert.match(face, /font-weight: 400 800/)
  }
  assert.equal(zh.size, 12882)
  for (const c of '日汐博客只言片语友情链接关于博主历史归档') assert.ok(zh.has(c.codePointAt(0)))
})
test('XuHome reading areas include articles and pages, notes, archives, homepage; all visible site text and cron retained', () => {
  assert.match(read('pages/_app.js'), /styles\/rixi-reading.css/)
  assert.match(read('themes/xuhome/style.js'), /#theme-xuhome #notion-article[\s\S]*font-family: var\(--rixi-reading-font\)/)
  assert.match(read('themes/xuhome/components/ArticleInfo.js'), /rixi-reading-title/)
  assert.match(read('themes/xuhome/components/BlogItem.js'), /rixi-reading-summary/)
  assert.match(read('themes/xuhome/components/BlogArchiveItem.js'), /rixi-reading-title/)
  assert.match(read('pages/notes/index.js'), /rixi-reading-copy whitespace-pre-wrap/)
  assert.match(read('pages/notes/index.js'), /aria-label='查看 X 原文/)
  assert.match(css, /:is\(pre, code, kbd, samp, \.notion-code, \.notion-inline-code, \.hljs, \.code-side-panel-code\)/)
  assert.deepEqual(JSON.parse(read('vercel.json')).crons, [{ path:'/api/x-auth/sync', schedule:'0 1 * * 5' }])
})

test('all UI typography inherits the serif pair; code, math and icon fonts are protected', () => {
  assert.match(css, /#theme-xuhome,\s*body:has\(#theme-xuhome\)\s*\{[^}]*font-family: var\(--rixi-reading-font\)/)
  assert.match(css, /:is\(\.font-sans, \.font-serif, \.font-mono, button, input, select, textarea, option\):not\(/)
  assert.match(css, /\.fa-brands, \.katex, \.katex \*, pre, code/)
  assert.match(css, /#theme-xuhome #twikoo[^}]*font-family: var\(--rixi-reading-font\)/)
  assert.match(css, /\.code-side-panel-code\)[\s\S]*font-family: ui-monospace/)
  assert.ok(!css.includes('@apply font-sans'))
})
