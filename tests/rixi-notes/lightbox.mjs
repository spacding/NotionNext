import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { moveImageIndex, articleImages, articlePhoto } from '../../lib/rixi-lightbox.mjs'

function image({ src = 'https://example.com/p.jpg', alt = '', linked = false, gallery = false, hd = null } = {}) {
  return {
    currentSrc: src,
    alt,
    closest: selector => selector === 'a[href]' ? (linked ? {} : null) : (gallery ? {} : null),
    getAttribute: name => name === 'src' ? src : name === 'data-zoom-src' ? hd : null
  }
}

test('left and right wrap only within the current gallery, single images stay put', () => {
  assert.equal(moveImageIndex(0, -1, 3), 2)
  assert.equal(moveImageIndex(2, 1, 3), 0)
  assert.equal(moveImageIndex(1, 1, 3), 2)
  assert.equal(moveImageIndex(1, -1, 3), 0)
  assert.equal(moveImageIndex(0, -1, 1), 0)
  assert.equal(moveImageIndex(0, 1, 0), 0)
})

test('article selection keeps DOM order and excludes linked images and placeholders', () => {
  const first = image(), second = image({ src: 'https://example.com/second.jpg' })
  const linked = image({ linked: true })
  const placeholder = image({ src: 'data:image/png;base64,abc' })
  const gallery = image({ linked: true, gallery: true })
  const root = { querySelectorAll: selector => {
    assert.match(selector, /\.notion-asset-wrapper-image img:not\(\.lazy-image-preview\)/)
    return selector.includes('notion-collection-card-cover') ? [first, linked, placeholder, gallery, second] : [first, linked, placeholder, second]
  }}
  assert.deepEqual(articleImages(root), [first, second])
  assert.deepEqual(articleImages(root, true), [first, gallery, second])
  assert.deepEqual(articleImages(null), [])
})

test('article viewer preserves HD enhancement and thumbnail fallback', () => {
  const first = image({ alt: '测试图' })
  assert.deepEqual(articlePhoto(first, 0, value => value + '?width=1200'), {
    key:'0', src:'https://example.com/p.jpg?width=1200', fallbackSrc:'https://example.com/p.jpg', alt:'测试图'
  })
  const explicit = image({ hd:'https://example.com/hd.jpg' })
  assert.equal(articlePhoto(explicit, 1, () => assert.fail('explicit HD source should win')).src, 'https://example.com/hd.jpg')
})

test('both article and notes use the same accessible in-page viewer; original X link unchanged', () => {
  const read = file => fs.readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
  const note = read('pages/notes/index.js')
  const notion = read('components/NotionPage.js')
  const handler = read('components/RixiArticleLightbox.js')
  const modal = read('components/RixiImageLightbox.js')
  assert.match(note, /<RixiImageLightbox \{\.\.\.selection\}/)
  assert.doesNotMatch(note, /href=\{photo.src\}/)
  assert.match(note, /href=\{note.sourceUrl\}/)
  assert.match(notion, /isImageZoomable=\{!imageLightbox\}/)
  assert.match(notion, /<RixiArticleLightbox/)
  assert.match(handler, /<RixiImageLightbox/)
  assert.match(handler, /removeEventListener\('click', open, true\)/)
  assert.match(handler, /compressImage\(src, zoomWidth\)/)
  assert.match(modal, /dialog.showModal\(\)/)
  assert.match(modal, /onCancel=/)
  assert.match(modal, /event.target === event.currentTarget/)
  assert.match(modal, /event.key === 'ArrowLeft'/)
  assert.match(modal, /aria-label='上一张图片'/)
  assert.match(modal, /aria-label='下一张图片'/)
  assert.match(modal, /multiple &&/)
  assert.match(modal, /restoreFocus.focus/)
  assert.match(modal, /src !== photo.fallbackSrc/)
  assert.match(read('themes/xuhome/index.js'), /imageLightbox=\{post\?\.type === 'Post'\}/)
})

test('lightbox uses a single translucent backdrop and enlarged controls', () => {
  const modal = fs.readFileSync(new URL('../../components/RixiImageLightbox.js', import.meta.url), 'utf8')
  assert.match(modal, /bg-transparent[^']*backdrop:bg-black\/\[0\.55\]/)
  assert.doesNotMatch(modal, /bg-black\/90/)
  assert.match(modal, /h-14 w-14 sm:h-16 sm:w-16/)
  assert.match(modal, /h-8 w-8 sm:h-9 sm:w-9/)
})

test('lightbox is mounted outside Notion article CSS and enlarged image is borderless', () => {
  const modal = fs.readFileSync(new URL('../../components/RixiImageLightbox.js', import.meta.url), 'utf8')
  assert.match(modal, /createPortal\(\s*<dialog/)
  assert.match(modal, /<\/dialog>, document.body/)
  assert.match(modal, /object-contain select-none border-0 outline-none rounded-none shadow-none/)
})
