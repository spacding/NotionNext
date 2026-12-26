import { useState } from 'react'
import { copyPageLink, sharePage } from '../share-policy.mjs'

export default function ShareBar({ post }) {
  const [feedback, setFeedback] = useState('')
  const [manualUrl, setManualUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const handleAction = async (share) => {
    if (busy) return
    const url = window.location.href
    setBusy(true)
    setFeedback('')
    setManualUrl('')
    try {
      const result = share
        ? await sharePage(navigator, { title: post?.title || document.title, url })
        : await copyPageLink(navigator, url)
      if (result === 'copied') setFeedback('链接已复制！')
      if (result === 'manual') {
        setManualUrl(url)
        setFeedback('请手动复制链接')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className='flex flex-wrap items-center gap-2 py-4 mt-4'>
      <button
        type='button'
        disabled={busy}
        onClick={() => handleAction(false)}
        className='inline-flex items-center gap-1.5 border-2 border-[#0284c7] rounded-sm shadow-[2px_2px_0px_0px_#0284c7] bg-[#ffffff] dark:bg-slate-800 px-3 py-1.5 font-black text-sm text-[#0284c7] uppercase tracking-wider hover:bg-[#0ea5e9] hover:text-white active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all'
      >
        <i className='fas fa-link' aria-hidden='true' />
        复制链接
      </button>
      <button
        type='button'
        disabled={busy}
        onClick={() => handleAction(true)}
        className='inline-flex items-center gap-1.5 border-2 border-[#0284c7] rounded-sm shadow-[2px_2px_0px_0px_#0284c7] bg-[#ffffff] dark:bg-slate-800 px-3 py-1.5 font-black text-sm text-[#0284c7] uppercase tracking-wider hover:bg-[#0ea5e9] hover:text-white active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all'
      >
        <i className='fas fa-share-alt' aria-hidden='true' />
        分享
      </button>
      <span className='text-sm text-slate-500 dark:text-slate-400' role='status' aria-live='polite'>{feedback}</span>
      {manualUrl && (
        <input
          readOnly
          aria-label='手动复制页面链接'
          value={manualUrl}
          onFocus={e => e.target.select()}
          className='w-full min-w-0 border-2 border-[#0284c7] rounded-sm bg-white dark:bg-slate-800 p-2 text-sm'
        />
      )}
    </div>
  )
}
