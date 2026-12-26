import { useState, useEffect } from 'react'
import { siteConfig } from '@/lib/config'
import CONFIG from '../config'

function calcElapsed(since) {
  const diff = Date.now() - new Date(since).getTime()
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24)
  const minutes = Math.floor((diff / (1000 * 60)) % 60)
  const seconds = Math.floor((diff / 1000) % 60)
  return { days, hours, minutes, seconds }
}

export default function Uptime() {
  const enabled = siteConfig('XUHOME_UPTIME_ENABLE', false, CONFIG)
  const since = siteConfig('XUHOME_UPTIME_SINCE', '', CONFIG)
  const configuredTitle = siteConfig('XUHOME_UPTIME_TITLE', '已运行', CONFIG)
  const title = /^running$/i.test(String(configuredTitle).trim()) ? '已运行' : configuredTitle

  const [time, setTime] = useState(() => (since ? calcElapsed(since) : null))

  useEffect(() => {
    if (!enabled || !since) return
    const timer = setInterval(() => setTime(calcElapsed(since)), 1000)
    return () => clearInterval(timer)
  }, [since, enabled])

  if (!enabled || !since || !time) return null

  return (
    <div className='border-2 border-[#0284c7] rounded-sm shadow-[3px_3px_0px_0px_#0284c7] bg-[#ffffff] dark:bg-slate-800 p-4'>
      <h3 className='font-black text-sm text-[#0284c7] uppercase tracking-wider mb-3 border-b-2 border-[#fde68a] pb-2'>
        {title}
      </h3>

      <div className='grid grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] gap-1.5 text-center'>
        {[
          { value: time.days, label: '天' },
          { value: time.hours, label: '时' },
          { value: time.minutes, label: '分' },
          { value: time.seconds, label: '秒' }
        ].map((item, i) => (
          <div
            key={i}
            className='border-2 border-[#0284c7] rounded-sm shadow-[1px_1px_0px_0px_#0284c7] bg-[#fde68a] min-w-0 py-2'
            style={{ color: 'var(--xuhome-on-accent)' }}
          >
            <div className='font-mono text-base font-black tabular-nums leading-none break-all'>
              {String(item.value).padStart(2, '0')}
            </div>
            <div className='text-sm font-black uppercase mt-1 opacity-75'>
              {item.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
