import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { isSingleColumnPage } from '../../themes/xuhome/layout-policy.mjs'

test('friend links and about pages get centered single-column layouts', () => {
  for (const p of ['/friends', '/friends/', '/friends?theme=xuhome', '/friends#comments', '/about', '/about/', '/about?theme=xuhome', '/about#intro']) {
    assert.equal(isSingleColumnPage(undefined, p), true)
  }
  assert.equal(isSingleColumnPage({ slug: 'friends' }, ''), true)
  assert.equal(isSingleColumnPage({ slug: 'about' }, ''), true)
  assert.equal(isSingleColumnPage({ title: '关于博主', type: 'Page' }, '/profile'), true)
  assert.equal(isSingleColumnPage({ title: '关于博主', type: 'Post' }, '/article/about'), false)
  for (const p of ['/', '/archive', '/notes', '/article/friends', '/friends-other']) {
    assert.equal(isSingleColumnPage(undefined, p), false)
  }
  const source = fs.readFileSync(new URL('../../themes/xuhome/index.js', import.meta.url), 'utf8')
  assert.match(source, /!compactNotesLayout && !singleColumnPage && !fullWidth/)
  assert.match(source, /singleColumnPage \? 'w-full max-w-4xl mx-auto min-w-0 pb-16'/)
  assert.match(source, /isArticle \? 'sticky top-24'/)
  assert.match(source, /<Comment frontMatter=\{post\}/)
})

test('menu and share controls use 14px, mobile nav uses 16px', () => {
  const read = n => fs.readFileSync(new URL('../../themes/xuhome/components/' + n + '.js', import.meta.url), 'utf8')
  assert.match(read('MenuItemDrop'), /uppercase text-sm tracking-wider/)
  assert.match(read('ShareBar'), /font-black text-sm text-/)
  assert.match(read('MobileMenu'), /font-black text-base text-/)
  assert.match(read('BlogListPage'), /font-black text-\[15px\]/)
})


test('desktop TOC labels are 14px or larger and preserve scrolling/indentation', () => {
  const source = fs.readFileSync(new URL('../../themes/xuhome/components/SideBar.js', import.meta.url), 'utf8')
  assert.match(source, /'text-\[15px\] font-bold' : 'text-sm font-medium'/)
  assert.match(source, /'text-sm font-semibold'/)
  assert.match(source, /overflow-y-auto overscroll-contain/)
  assert.match(source, /item.indentLevel/)
})

test('site name next to logo is 16px and remains on one line', () => {
  const source = fs.readFileSync(new URL('../../themes/xuhome/components/NavBar.js', import.meta.url), 'utf8')
  assert.match(source, /tracking-widest text-base whitespace-nowrap/)
})

test('category and latest post labels are larger, and each share action has an accessible icon', () => {
  const read = n => fs.readFileSync(new URL('../../themes/xuhome/components/' + n + '.js', import.meta.url), 'utf8')
  const sidebar = read('SideBar')
  assert.match(sidebar, /text-sm text-\[#0284c7\][^']*'>\s*\{locale.COMMON.CATEGORY\}/)
  assert.match(sidebar, /text-sm text-\[#0284c7\][^']*'>\s*\{locale.COMMON.LATEST_POSTS\}/)
  assert.match(sidebar, /flex justify-between text-sm font-extrabold/)
  assert.match(sidebar, /text-sm font-extrabold[^']*py-1 truncate/)
  const share = read('ShareBar')
  assert.match(share, /fas fa-link' aria-hidden='true' \/>\s*复制链接/)
  assert.match(share, /fas fa-share-alt' aria-hidden='true' \/>\s*分享/)
})

test('friend-links navigation uses a two-person icon without changing its destination', () => {
  const source = fs.readFileSync(new URL('../../themes/xuhome/components/NavBar.js', import.meta.url), 'utf8')
  assert.match(source, /\{ \.\.\.link, icon: 'fas fa-user-friends' \}/)
})

test('archive date uses 14px and never wraps', () => {
  const source = fs.readFileSync(new URL('../../themes/xuhome/components/BlogArchiveItem.js', import.meta.url), 'utf8')
  assert.match(source, /text-sm font-black[^']*shrink-0 whitespace-nowrap[^']*tabular-nums/)
})

test('every sidebar section heading uses the same 14px size and weight', () => {
  const read = n => fs.readFileSync(new URL('../../themes/xuhome/components/' + n + '.js', import.meta.url), 'utf8')
  const source = read('SideBar')
  const titles = [...source.matchAll(/<h3 className='([^']+)'/g)]
  assert.equal(titles.length, 5)
  for (const [,className] of titles) assert.match(className, /font-black text-sm /)
  assert.match(read('Uptime'), /<h3 className='font-black text-sm /)
  assert.match(read('Announcement'), /className='font-black text-sm /)
})

test('notes dates retain the same YYYY-MM-DD display and search value', () => {
  const source = fs.readFileSync(new URL('../../pages/notes/index.js', import.meta.url), 'utf8')
  assert.match(source, /<time dateTime=\{note.date\}[^>]*>\{note.date\}<\/time>/)
  assert.match(source, /\[note.displayText, note.date\]/)
  assert.ok(!source.includes("note.date.replaceAll"))
})

test('small UI text has a 14px minimum in utilities, Notion and comments', () => {
  const read = file => fs.readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
  assert.match(read('tailwind.config.js'), /fontSize: \{ xs: \['0.875rem', \{ lineHeight: '1.25rem' \}\] \}/)
  const files = [
    'themes/xuhome/index.js', 'themes/xuhome/components/ArticleInfo.js',
    'themes/xuhome/components/BlogItem.js', 'themes/xuhome/components/Footer.js',
    'themes/xuhome/components/Uptime.js', 'themes/xuhome/components/RecommendPosts.js',
    'pages/notes/index.js'
  ]
  for (const file of files) assert.doesNotMatch(read(file), /\btext-xs\b|text-\[(?:10|11|12|13)px\]/)
  const css = read('styles/rixi-reading.css')
  assert.match(css, /\.notion-bookmark-description[\s\S]*?font-size: 0.875rem/)
  assert.match(css, /\.el-input__count[\s\S]*?font-size: 0.875rem/)
  assert.match(css, /\[class~="text-\[10px\]"\][\s\S]*?\.katex \*[\s\S]*?font-size: 0.875rem/)
})
