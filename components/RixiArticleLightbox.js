import { useEffect, useState } from 'react'
import { compressImage } from '@/lib/db/notion/mapImage'
import { articleImages, articlePhoto } from '@/lib/rixi-lightbox.mjs'
import RixiImageLightbox from './RixiImageLightbox'

// The Notion renderer owns the article markup. Only upgrade its established
// image figures (and galleries explicitly configured as non-navigating).
export default function RixiArticleLightbox({ articleRef, includeGallery, zoomWidth }) {
  const [selection, setSelection] = useState(null)

  useEffect(() => {
    const root = articleRef.current
    if (!root) return
    const originals = new Map()

    function restore(image, original) {
      for (const [name, value] of original.attributes) {
        if (value === null) image.removeAttribute(name)
        else image.setAttribute(name, value)
      }
      if (!original.hadCursor) image.classList.remove('cursor-zoom-in')
    }

    function updateTriggers() {
      const eligible = new Set(articleImages(root, includeGallery))
      for (const [image, original] of originals) {
        if (!eligible.has(image)) {
          restore(image, original)
          originals.delete(image)
        }
      }
      for (const image of eligible) {
        if (originals.has(image)) continue
        originals.set(image, {
          attributes: ['tabindex', 'role', 'aria-label'].map(name => [name, image.getAttribute(name)]),
          hadCursor: image.classList.contains('cursor-zoom-in')
        })
        image.setAttribute('tabindex', '0')
        image.setAttribute('role', 'button')
        image.setAttribute('aria-label', '查看大图：' + (image.alt || '文章图片'))
        image.classList.add('cursor-zoom-in')
      }
    }

    function open(event) {
      if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return
      if (event.type === 'click' && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return
      if (event.target.tagName !== 'IMG') return
      // Filter collapsed or otherwise hidden images; retain DOM order.
      const images = articleImages(root, includeGallery).filter(image => image.getClientRects().length)
      let target = event.target
      if (target.classList.contains('lazy-image-preview')) {
        target = target.closest('.lazy-image-wrapper')?.querySelector('.lazy-image-real')
      }
      const initialIndex = images.indexOf(target)
      if (initialIndex < 0) return
      event.preventDefault()
      event.stopPropagation()
      const photos = images.map((image, index) => articlePhoto(image, index, src => compressImage(src, zoomWidth)))
      setSelection({ photos, initialIndex, trigger: target })
    }

    updateTriggers()
    const observer = new MutationObserver(updateTriggers)
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href'] })
    root.addEventListener('click', open, true)
    root.addEventListener('keydown', open, true)
    return () => {
      observer.disconnect()
      root.removeEventListener('click', open, true)
      root.removeEventListener('keydown', open, true)
      for (const [image, original] of originals) restore(image, original)
    }
  }, [articleRef, includeGallery, zoomWidth])

  if (!selection) return null
  return <RixiImageLightbox {...selection} onClose={() => setSelection(null)} />
}
