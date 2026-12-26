import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { moveImageIndex } from '@/lib/rixi-lightbox.mjs'

function Arrow({ direction }) {
  return (
    <svg viewBox='0 0 24 24' className='h-8 w-8 sm:h-9 sm:w-9' fill='none' stroke='currentColor' strokeWidth='2.5' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
      <path d={direction === -1 ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
    </svg>
  )
}

function FullImage({ photo }) {
  const [src, setSrc] = useState(photo.src)
  const [failed, setFailed] = useState(false)
  if (failed) return <p role='status' className='text-sm text-white'>图片暂时无法加载</p>
  return (
    <img
      src={src}
      alt={photo.alt || '大图'}
      decoding='async'
      draggable={false}
      className='block max-h-[82dvh] max-w-[calc(100vw-2rem)] sm:max-w-[calc(100vw-10rem)] object-contain select-none border-0 outline-none rounded-none shadow-none'
      onError={() => {
        if (photo.fallbackSrc && src !== photo.fallbackSrc) setSrc(photo.fallbackSrc)
        else setFailed(true)
      }}
    />
  )
}

export default function RixiImageLightbox({ photos, initialIndex, trigger, onClose }) {
  const [index, setIndex] = useState(initialIndex)
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const photo = photos[index]
  const multiple = photos.length > 1

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const restoreFocus = trigger || document.activeElement
    const htmlOverflow = document.documentElement.style.overflow
    const bodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    closeRef.current?.focus({ preventScroll: true })
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close()
      document.documentElement.style.overflow = htmlOverflow
      document.body.style.overflow = bodyOverflow
      if (restoreFocus?.isConnected) restoreFocus.focus?.({ preventScroll: true })
    }
  }, [trigger])

  function move(direction) {
    setIndex(current => moveImageIndex(current, direction, photos.length))
  }

  const buttonClass = 'absolute z-10 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-black/60 text-white shadow-lg hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'
  if (!photo || typeof document === 'undefined') return null
  // Place the overlay outside Notion article styles (image borders, padding, width).
  return createPortal(
    <dialog
      ref={dialogRef}
      aria-label='图片预览'
      aria-modal='true'
      className='fixed inset-0 m-0 hidden h-[100dvh] max-h-none w-screen max-w-none items-center justify-center overflow-hidden border-0 bg-transparent p-0 text-white backdrop:bg-black/[0.55] open:flex'
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        } else if (multiple && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault()
          move(event.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
    >
      <button
        type='button'
        ref={closeRef}
        aria-label='关闭图片预览'
        className={buttonClass + ' right-3 top-3'}
        onClick={onClose}
      >
        <svg viewBox='0 0 24 24' className='h-8 w-8 sm:h-9 sm:w-9' fill='none' stroke='currentColor' strokeWidth='2.5' strokeLinecap='round' aria-hidden='true'><path d='m6 6 12 12M18 6 6 18' /></svg>
      </button>
      {multiple && (
        <>
          <button type='button' aria-label='上一张图片' className={buttonClass + ' left-2 top-1/2 -translate-y-1/2 sm:left-4'} onClick={() => move(-1)}>
            <Arrow direction={-1} />
          </button>
          <button type='button' aria-label='下一张图片' className={buttonClass + ' right-2 top-1/2 -translate-y-1/2 sm:right-4'} onClick={() => move(1)}>
            <Arrow direction={1} />
          </button>
        </>
      )}
      <FullImage key={index} photo={photo} />
      {multiple && <div aria-live='polite' className='pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-sm text-white tabular-nums'>{index + 1} / {photos.length}</div>}
    </dialog>, document.body
  )
}
