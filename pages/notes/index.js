import Head from 'next/head'
import { useEffect, useState } from 'react'
import { fetchGlobalAllData } from '@/lib/db/SiteDataApi'
import { LayoutBase as NotesLayout } from '@/themes/xuhome'
import { noteDisplayParts, metricText } from '@/lib/rixi-notes/note-display.mjs'
import { TYPES, FILTERS, noteKind, matchesKind, referenceAction, referenceHandle } from '@/lib/rixi-notes/activity-display.mjs'
import RixiImageLightbox from '@/components/RixiImageLightbox'

// Clearly labeled preview copy. Replace with approved posts, never a raw X archive.
const NOTES = [
  { id: 'example-quote', kind: 'quote', referenceAuthor: 'example_writer', date: '2026-12-19', text: '与其追求更多记录，不如让已经记下来的东西真正被看见。', metrics: { likes: 8, replies: 2, bookmarks: 1 } },
  { id: 'example-reply', kind: 'reply', referenceAuthor: 'example_reader', date: '2026-12-18', text: '我也觉得，工具的价值在于减少打断，而不只是增加功能。', metrics: { likes: 4, replies: 1, bookmarks: 0 } },
  { id: 'example-repost', kind: 'repost', referenceAuthor: 'example_studio', date: '2026-12-17', text: '' },
  { id: 'desk-light', date: '2026-12-16', text: '傍晚那束光只在桌上停了十几分钟。挪开杯子，桌面就像换了一张底片。\n示例链接：https://example.com', metrics: { likes: 12, replies: 3, bookmarks: 2 } },
  { id: 'wifi-name', date: '2026-12-14', text: '给家里的 Wi-Fi 重新命名。真正省事的不是改设置，而是先记下哪些设备还连着旧网络。', metrics: { likes: 6, replies: 1, bookmarks: 0 } },
  { id: 'short-note', date: '2026-12-11', text: '有些想法不必凑成一篇长文。留两句话，过一阵子再看，反而更容易记起当时在想什么。', metrics: { likes: 8, replies: 0, bookmarks: 1 } },
  { id: 'short-link-example', date: '2026-12-07', text: '外链与附件链接显示示例。体验地址： https://t.co/CP8npuJNIG https://t.co/uZBXWFj3Vs' },
  { id: 'blank-space', date: '2026-11-29', text: '以前总觉得留白是没做完。现在觉得，知道哪里不用再加东西，也是一种完成。', metrics: { likes: 4, replies: 0, bookmarks: 1 } }
]
const INITIAL_LIMIT = 12
const IS_PREVIEW = process.env.NEXT_PUBLIC_VERCEL_ENV === 'preview'
const PREVIEW_PHOTOS = IS_PREVIEW ? [{ key:'logo',src:'/rixi-logo.png',alt:'图片布局示例（非 X 推文附件）' }, { key:'avatar',src:'/avatar.png',alt:'图片布局示例（非 X 推文附件）' }] : []

function XIcon() {
  return <svg viewBox='0 0 24 24' className='h-4 w-4 shrink-0' fill='currentColor' aria-hidden='true' focusable='false'>
                        <path d='M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.64 7.584H.47l8.6-9.835L0 1.154h7.594l5.243 6.932zm-1.29 19.49h2.039L6.488 3.24H4.3z' />
                      </svg>
}

const PROFILE_URL = 'https://x.com/sunmrcln0l'
const DEFAULT_PROFILE = { name: 'Sunmrc', avatarUrl: '/rixi-logo.png' }
const ACTION_BASE = 'inline-flex min-h-11 items-center gap-1.5 rounded-md tabular-nums hover:text-[color:var(--xuhome-console-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--xuhome-console-primary)]'

function NoteAuthor({ profile, note, example }) {
  const kind = noteKind(note)
  const date = note.date
  const author = referenceHandle(note)
  const verb = { reply: '回复', repost: '转发', quote: '引用' }[kind]
  return (
    <div className='mb-3 flex min-w-0 flex-wrap items-center gap-2 text-sm'>
      <a href={PROFILE_URL} target='_blank' rel='noopener noreferrer' className='inline-flex min-w-0 items-center gap-2 font-semibold hover:text-[color:var(--xuhome-console-primary)] focus-visible:ring-2 focus-visible:ring-[var(--xuhome-console-primary)]' aria-label={profile.name + ' 的 X 主页'}>
        <img src={profile.avatarUrl} alt='' width={24} height={24} className='h-6 w-6 shrink-0 rounded-full object-cover' onError={event => { if (event.currentTarget.getAttribute('src') !== DEFAULT_PROFILE.avatarUrl) event.currentTarget.src = DEFAULT_PROFILE.avatarUrl }} />
        <span className='break-words'>{profile.name}</span>
      </a>
      <span aria-hidden='true' className='text-[color:var(--xuhome-console-text-secondary)]'>·</span>
      <time dateTime={date} className='whitespace-nowrap tabular-nums text-[color:var(--xuhome-console-text-secondary)]'>{date}</time>
      {verb && <>
        <span aria-hidden='true' className='text-[color:var(--xuhome-console-text-secondary)]'>·</span>
        <span className='inline-flex min-w-0 flex-wrap items-baseline gap-1 text-sm text-[color:var(--xuhome-console-text-secondary)]'>
          <span>{verb}</span>
          {author && (example ? <span className='font-medium'>@{author}</span> : <a href={'https://x.com/' + author} target='_blank' rel='noopener noreferrer' className='font-medium break-all hover:text-[color:var(--xuhome-console-primary)] focus-visible:ring-2 focus-visible:ring-[var(--xuhome-console-primary)]' aria-label={author + ' 的 X 主页'}>@{author}</a>)}
        </span>
      </>}
    </div>
  )
}

function NoteActions({ note, example }) {
  if (noteKind(note) === 'repost') return null // Do not imply someone else's engagement is the owner's.
  return (
    <div className='mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[color:var(--xuhome-console-text-secondary)]'>
      {[['likes', '喜欢', 'fas fa-heart'], ['replies', '评论', 'fas fa-comment'], ['bookmarks', '书签', 'fas fa-bookmark']].map(([key, label, icon]) => {
        const count = metricText(note.metrics?.[key])
        const content = <><span className='inline-flex h-4 w-4 shrink-0 items-center justify-center text-base leading-none'><i className={icon} aria-hidden='true' /></span>{count}</>
        const description = label + '：' + (count === '—' ? '待同步' : count)
        return note.sourceUrl
          ? <a key={key} href={note.sourceUrl} target='_blank' rel='noopener noreferrer' className={ACTION_BASE} title={description + ' · 在 X 查看'} aria-label={description + '，在 X 查看原文（新标签页）'}>{content}</a>
          : <span key={key} className='inline-flex min-h-11 items-center gap-1.5 tabular-nums' title={description} aria-label={description}>{content}</span>
      })}
      {note.sourceUrl
        ? <a href={note.sourceUrl} target='_blank' rel='noopener noreferrer' aria-label='查看 X 原文（新标签页）' title='查看 X 原文' className={ACTION_BASE + ' justify-center'}><XIcon /></a>
        : example && <span title='预览示例，无原文链接' aria-hidden='true' className='inline-flex min-h-11 items-center justify-center opacity-60'><XIcon /></span>}
    </div>
  )
}

function ReferenceCard({ note, example }) {
  const action = referenceAction(note)
  if (!action) return null
  const kind = noteKind(note)
  const label = kind === 'reply' ? '回复了一条推文' : kind === 'quote' ? '引用了一条推文' : '转发了一条推文'
  const shared = 'mt-3 flex min-h-16 w-full items-center gap-3 rounded-xl border px-4 py-3 text-sm'
  const style = { borderColor: 'color-mix(in srgb, var(--xuhome-console-border) 55%, transparent)', background: 'color-mix(in srgb, var(--xuhome-console-primary) 4%, var(--xuhome-console-card))' }
  const content = <>
    <span className='inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[color:var(--xuhome-console-primary)]' style={{background:'color-mix(in srgb, var(--xuhome-console-primary) 10%, transparent)'}}><XIcon /></span>
    <span className='min-w-0 flex-1'>
      <span className='block font-semibold'>{label}</span>
      <span className='mt-0.5 block text-[color:var(--xuhome-console-text-secondary)]'>{action.label}{example ? ' · 预览示例' : ' · 在 X 中打开'}</span>
    </span>
    <i className='fas fa-arrow-up-right-from-square shrink-0 text-[color:var(--xuhome-console-primary)]' aria-hidden='true' />
  </>
  return action.href && !example
    ? <a href={action.href} target='_blank' rel='noopener noreferrer' className={shared + ' hover:border-[var(--xuhome-console-primary)] focus-visible:ring-2 focus-visible:ring-[var(--xuhome-console-primary)]'} style={style} aria-label={action.label + '（在 X 中打开，新标签页）'}>{content}</a>
    : <div className={shared} style={style}>{content}</div>
}

function PhotoGrid({ photos }) {
  const [selection, setSelection] = useState(null)
  if (!Array.isArray(photos) || !photos.length) return null
  return (
    <>
      <div className={photos.length === 1 ? 'mt-3 max-w-lg' : 'mt-3 grid max-w-lg grid-cols-2 gap-2'}>
        {photos.map((photo, index) => (
          <button
            key={photo.key}
            type='button'
            onClick={event => setSelection({ photos, initialIndex: index, trigger: event.currentTarget })}
            aria-label={`查看第 ${index + 1} 张图片：${photo.alt || '推文图片'}`}
            className='block w-full cursor-zoom-in overflow-hidden rounded-xl border border-[var(--xuhome-console-border)] focus:ring-2 focus:ring-[var(--xuhome-console-primary)]'
          >
            <img src={photo.src} alt={photo.alt || '推文图片'} loading='lazy' decoding='async' className={'block w-full ' + (photos.length === 1 ? 'max-h-[640px] object-contain' : 'aspect-square object-cover')} width={photo.width} height={photo.height} />
          </button>
        ))}
      </div>
      {selection && <RixiImageLightbox {...selection} onClose={() => setSelection(null)} />}
    </>
  )
}

export default function NotesPage() {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [limit, setLimit] = useState(INITIAL_LIMIT)
  const [feed, setFeed] = useState(() => IS_PREVIEW ? { mode: 'example', posts: NOTES } : { mode: 'loading', posts: [] })
  useEffect(() => {
    if (IS_PREVIEW) return // Preview is deterministic and never reads live X data.
    let cancelled = false
    let inFlight = false
    const refresh = () => {
      if (cancelled || inFlight) return
      inFlight = true
      fetch('/api/x-auth/notes', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (cancelled) return
        if (!data) {
          if (!IS_PREVIEW) setFeed({ mode: 'unavailable', posts: [] })
          return
        }
        if (data.mode === 'example' && IS_PREVIEW) return
        if (data.mode === 'live' && Array.isArray(data.posts)) {
          setFeed({ mode: 'live', posts: data.posts, syncedAt: data.syncedAt, profile: data.profile, activityEnabled: data.activityEnabled === true })
        } else {
          setFeed({ mode: 'pending', posts: [], activityEnabled: data.activityEnabled === true })
        }
      })
      .catch(() => {
        if (!cancelled && !IS_PREVIEW) setFeed({ mode: 'unavailable', posts: [] })
      })
      .finally(() => { inFlight = false })
    }
    refresh()
    const interval = setInterval(() => { if (document.visibilityState === 'visible') refresh() }, 15 * 60 * 1000)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { cancelled = true; clearInterval(interval); document.removeEventListener('visibilitychange', onVisible) }
  }, [])
  const profile = {
    name: typeof feed.profile?.name === 'string' && feed.profile.name.trim() ? feed.profile.name : DEFAULT_PROFILE.name,
    avatarUrl: feed.profile?.hasAvatar === true ? '/api/x-auth/avatar' : DEFAULT_PROFILE.avatarUrl
  }
  const activityUI = IS_PREVIEW || feed.activityEnabled === true
  const keyword = query.trim().toLowerCase()
  const matching = feed.posts.map(note => {
    const displayParts = noteDisplayParts(note.text, note.links, note.id, note.date)
    return { ...note, displayParts, displayText: displayParts.map(part => part.text).join('') }
  }).filter(note =>
    matchesKind(note, activityUI ? type : 'all') &&
    [note.displayText, note.date, TYPES[noteKind(note)] || '', referenceHandle(note) ? '@' + referenceHandle(note) : ''].some(value => typeof value === 'string' && value.toLowerCase().includes(keyword))
  ).sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date) || b.id.localeCompare(a.id))
  const visible = matching.slice(0, limit)

  function reset() {
    setQuery('')
    setType('all')
    setLimit(INITIAL_LIMIT)
  }

  return (
    <section aria-labelledby='notes-title' className='mx-auto max-w-3xl text-[color:var(--xuhome-console-text)]'>
      <Head>
        <title>只言片语 · 日汐博客</title>
        <meta name='robots' content='noindex,nofollow' key='robots' />
      </Head>
      <div className='relative overflow-hidden rounded-2xl border px-5 py-6 sm:px-8 sm:py-8' style={{ borderColor: 'var(--xuhome-console-border)', background: 'var(--xuhome-console-card)' }}>
        <span aria-hidden='true' className='pointer-events-none absolute -right-8 -top-20 rixi-reading text-[14rem] leading-none text-[color:var(--xuhome-console-primary)] opacity-10 sm:right-4'>汐</span>
        <h1 id='notes-title' className='relative rixi-reading-title text-4xl sm:text-5xl font-semibold tracking-wide'>只言片语</h1>
        <p className='relative mt-4 rixi-reading rixi-reading-copy text-base text-[color:var(--xuhome-console-text-secondary)]'>不成篇的想法，也值得留一笔。</p>
        <p className='relative mt-5 text-sm text-[color:var(--xuhome-console-text-secondary)]'>{feed.mode === 'live' ? (activityUI ? '来自 @sunmrcln0l 的公开动态' : '来自 @sunmrcln0l 的公开原创推文') : feed.mode === 'loading' ? '正在加载片语…' : feed.mode === 'unavailable' ? '片语暂时无法加载，请稍后刷新' : feed.mode === 'pending' ? '正在等待 X 同步' : '预览 · 内容为示例'}</p>
      </div>
      <div className='mt-6 space-y-3 pb-2'>
        {activityUI && <div role='group' aria-label='动态类型' className='flex flex-wrap gap-2'>
          {FILTERS.map(([key,label]) => <button type='button' key={key} aria-pressed={type === key} onClick={() => { setType(key); setLimit(INITIAL_LIMIT) }} className='min-h-10 rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[var(--xuhome-console-primary)]' style={{borderColor: type === key ? 'var(--xuhome-console-primary)' : 'color-mix(in srgb, var(--xuhome-console-border) 55%, transparent)', color: type === key ? 'var(--xuhome-console-primary)' : 'var(--xuhome-console-text-secondary)', background: type === key ? 'color-mix(in srgb, var(--xuhome-console-primary) 11%, var(--xuhome-console-card))' : 'var(--xuhome-console-card)'}}>{label}</button>)}
        </div>}
        <div className='relative'>
          <label htmlFor='notes-search' className='sr-only'>搜索只言片语</label>
          <input
            id='notes-search'
            type='search'
            placeholder={activityUI ? '搜索正文、类型或日期' : '搜索正文或日期'}
            value={query}
            onChange={event => { setQuery(event.target.value); setLimit(INITIAL_LIMIT) }}
            className='w-full rounded-xl border px-4 py-3 text-base outline-none focus:ring-2 focus:ring-[var(--xuhome-console-primary)]' style={{ borderColor: 'var(--xuhome-console-border)', background: 'var(--xuhome-console-card)' }}
          />
        </div>
        <p className='text-sm text-[color:var(--xuhome-console-text-secondary)]' role='status'>{feed.mode === 'loading' ? '正在加载…' : `共 ${matching.length} 条片语`}</p>
      </div>
      {visible.length ? (
        <ol className='mt-4 space-y-4 sm:space-y-5'>
          {visible.map(note => (
            <li key={note.id} id={note.id} className='scroll-mt-24'>
              <article className='rounded-2xl border p-5 sm:p-6' style={{ background: 'var(--xuhome-console-card)', borderColor: 'color-mix(in srgb, var(--xuhome-console-border) 45%, transparent)', boxShadow: '0 3px 12px color-mix(in srgb, var(--xuhome-console-primary) 7%, transparent)' }}>
                <NoteAuthor profile={profile} note={note} example={feed.mode === 'example'} />
                <div className='min-w-0'>
                  {note.displayText && <p className='rixi-reading rixi-reading-copy whitespace-pre-wrap break-words text-base leading-8'>{note.displayParts.map((part, index) => part.href ? <a key={index} href={part.href} target='_blank' rel='noopener noreferrer' className='break-all text-[color:var(--xuhome-console-primary)] underline underline-offset-4'>{part.text}</a> : part.text)}</p>}
                  {noteKind(note) !== 'repost' && <PhotoGrid photos={note.photos || (feed.mode === 'example' && note.id === 'desk-light' ? PREVIEW_PHOTOS : [])} />}
                  <ReferenceCard note={note} example={feed.mode === 'example'} />
                  <NoteActions note={note} example={feed.mode === 'example'} />
                </div>
              </article>
            </li>
          ))}
        </ol>
      ) : (
        <div className='py-12 text-center text-[color:var(--xuhome-console-text-secondary)]'>
          <p>{feed.mode === 'loading' ? '正在加载真实推文…' : feed.mode === 'unavailable' ? '暂时无法获取片语，请稍后刷新。' : feed.mode === 'pending' ? '等待下一次同步。' : '没有找到符合条件的片语。'}</p>
          {(query || type !== 'all') && <button type='button' className='mt-3 underline underline-offset-4' onClick={reset}>清除筛选</button>}
        </div>
      )}
      {visible.length < matching.length && (
        <button type='button' className='mt-5 rounded-xl border border-[var(--xuhome-console-border)] px-4 py-2 text-sm text-[color:var(--xuhome-console-primary)]' onClick={() => setLimit(limit + INITIAL_LIMIT)}>加载更多</button>
      )}
    </section>
  )
}

// Opt out of the app's dynamic theme loader on this preview route. A single
// statically imported layout owns both its navigation and its footer.
NotesPage.getLayout = (page, pageProps) => (
  <NotesLayout {...pageProps} compactNotesLayout>{page}</NotesLayout>
)

export async function getStaticProps({ locale }) {
  const props = (await fetchGlobalAllData({ from: 'notes-preview', locale })) || {}
  delete props.allPages
  return {
    props: {
      ...props,
      compactNotesLayout: true,
      NOTION_CONFIG: { ...props.NOTION_CONFIG, THEME: 'xuhome', THEME_SWITCH: false }
    }
  }
}
