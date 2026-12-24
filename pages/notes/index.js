import Head from 'next/head'
import { useState } from 'react'
import { fetchGlobalAllData } from '@/lib/db/SiteDataApi'
import { LayoutBase as NotesLayout } from '@/themes/xuhome'

// Clearly labeled preview copy. Replace with approved posts, never a raw X archive.
const NOTES = [
  { id: 'desk-light', date: '2026-12-16', category: '留痕', text: '傍晚那束光只在桌上停了十几分钟。挪开杯子，桌面就像换了一张底片。' },
  { id: 'wifi-name', date: '2026-12-14', category: '现场', text: '给家里的 Wi-Fi 重新命名。真正省事的不是改设置，而是先记下哪些设备还连着旧网络。' },
  { id: 'short-note', date: '2026-12-11', category: '观测', text: '有些想法不必凑成一篇长文。留两句话，过一阵子再看，反而更容易记起当时在想什么。' },
  { id: 'blank-space', date: '2026-11-29', category: '校准', text: '以前总觉得留白是没做完。现在觉得，知道哪里不用再加东西，也是一种完成。' }
]
const CATEGORIES = ['全部', '现场', '留痕', '观测', '校准']
const INITIAL_LIMIT = 12

export default function NotesPage() {
  const [category, setCategory] = useState('全部')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(INITIAL_LIMIT)
  const keyword = query.trim().toLowerCase()
  const matching = NOTES.filter(note =>
    (category === '全部' || note.category === category) &&
    [note.text, note.category, note.date].some(value => value.toLowerCase().includes(keyword))
  ).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  const visible = matching.slice(0, limit)

  function reset() {
    setCategory('全部')
    setQuery('')
    setLimit(INITIAL_LIMIT)
  }

  return (
    <section aria-labelledby='notes-title' className='mx-auto max-w-3xl text-stone-900 dark:text-stone-100'>
      <Head>
        <title>片语预览 · 日汐博客</title>
        <meta name='robots' content='noindex,nofollow' key='robots' />
      </Head>
      <div className='relative overflow-hidden rounded-2xl border border-stone-200 bg-[#faf4e9] px-5 py-6 dark:border-stone-700 dark:bg-stone-800 sm:px-8 sm:py-8'>
        <span aria-hidden='true' className='pointer-events-none absolute -right-8 -top-20 font-serif text-[14rem] leading-none text-amber-900/[0.06] dark:text-amber-100/10 sm:right-4'>汐</span>
        <h1 id='notes-title' className='relative font-serif text-4xl sm:text-5xl font-semibold tracking-wide'>片语</h1>
        <p className='relative mt-4 text-base text-stone-700 dark:text-stone-300'>不成篇的想法，也值得留一笔。</p>
        <p className='relative mt-5 text-xs text-stone-600 dark:text-stone-300'>预览 · 内容为示例</p>
      </div>
      <div className='mt-6 space-y-4 border-b border-stone-200 pb-5 dark:border-stone-700'>
        <div className='relative'>
          <label htmlFor='notes-search' className='sr-only'>搜索片语</label>
          <input
            id='notes-search'
            type='search'
            placeholder='搜索正文、分类或日期'
            value={query}
            onChange={event => { setQuery(event.target.value); setLimit(INITIAL_LIMIT) }}
            className='w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:ring-2 focus:ring-amber-700 dark:border-stone-600 dark:bg-stone-900'
          />
        </div>
        <div className='flex flex-wrap items-center gap-2' role='group' aria-label='片语分类'>
          {CATEGORIES.map(item => (
            <button
              key={item}
              type='button'
              aria-pressed={item === category}
              onClick={() => { setCategory(item); setLimit(INITIAL_LIMIT) }}
              className={item === category
                ? 'rounded-full bg-stone-900 px-3.5 py-2 text-sm font-medium text-white dark:bg-amber-100 dark:text-stone-900'
                : 'rounded-full border border-stone-300 px-3.5 py-2 text-sm hover:border-amber-700 dark:border-stone-600'}
            >{item}</button>
          ))}
        </div>
        <p className='text-xs text-stone-600 dark:text-stone-300' role='status'>共 {matching.length} 条片语</p>
      </div>
      {visible.length ? (
        <ol className='mt-1 divide-y divide-stone-200 dark:divide-stone-700'>
          {visible.map(note => (
            <li key={note.id} id={note.id} className='scroll-mt-24 py-6'>
              <article className='grid gap-2 sm:grid-cols-[8rem_1fr] sm:gap-4'>
                <div className='flex items-center gap-3 text-sm sm:flex-col sm:items-start sm:gap-1'>
                  <time dateTime={note.date} className='tabular-nums text-stone-600 dark:text-stone-300'>{note.date.replaceAll('-', '.')}</time>
                  <span className='text-xs font-medium text-amber-900 dark:text-amber-200'>{note.category}</span>
                </div>
                <p className='min-w-0 whitespace-pre-wrap break-words text-base leading-8'>{note.text}</p>
              </article>
            </li>
          ))}
        </ol>
      ) : (
        <div className='py-12 text-center text-stone-600 dark:text-stone-300'>
          <p>没有找到符合条件的片语。</p>
          <button type='button' className='mt-3 underline underline-offset-4' onClick={reset}>清除筛选</button>
        </div>
      )}
      {visible.length < matching.length && (
        <button type='button' className='mt-4 rounded-xl border border-stone-300 px-4 py-2 text-sm dark:border-stone-600' onClick={() => setLimit(limit + INITIAL_LIMIT)}>加载更多</button>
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
