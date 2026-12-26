// A gallery is bounded to the images in its current note or article.
export function moveImageIndex(index, direction, length) {
  if (!Number.isInteger(length) || length < 1) return 0
  return ((index + direction) % length + length) % length
}

export function articleImages(root, includeGallery = false) {
  if (!root) return []
  const selector = '.notion-asset-wrapper-image img:not(.lazy-image-preview)' +
    (includeGallery ? ', .notion-collection-card-cover img:not(.lazy-image-preview)' : '')
  return [...root.querySelectorAll(selector)].filter(image => {
    const gallery = image.closest('.notion-collection-card-cover')
    // Keep deliberately linked Notion images as links. A disabled gallery
    // is different: its card is already configured to preview, not navigate.
    if (image.closest('a[href]') && !(includeGallery && gallery)) return false
    const source = image.currentSrc || image.getAttribute('src')
    return Boolean(source) && !source.startsWith('data:')
  })
}

export function articlePhoto(image, index, hdSource) {
  const fallbackSrc = image.currentSrc || image.getAttribute('src')
  const src = image.getAttribute('data-zoom-src') || hdSource(fallbackSrc) || fallbackSrc
  return { key: String(index), src, fallbackSrc, alt: image.alt || '文章图片' }
}
