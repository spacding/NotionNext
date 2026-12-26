import { useState } from 'react'
import { useRouter } from 'next/router'
import TwikooCommentCount from '@/components/TwikooCommentCount'
import SmartLink from '@/components/SmartLink'

function CoverPreview({ thumbnail, cover }) {
  const [src, setSrc] = useState(thumbnail || cover)
  const [failed, setFailed] = useState(false)
  if (!src || failed) return null

  return (
    <div className='hidden shrink-0 overflow-hidden rounded-sm border-2 border-[#0284c7] min-[360px]:block w-[84px] min-[400px]:w-[96px] sm:w-32 md:w-40 lg:w-48 xl:w-52 aspect-video'>
      <img
        src={src}
        alt=''
        loading='lazy'
        decoding='async'
        width={320}
        height={180}
        className='block h-full w-full object-cover object-center'
        onError={() => {
          if (cover && src !== cover) setSrc(cover)
          else setFailed(true)
        }}
      />
    </div>
  )
}

// Keep category, tag and search listings on their existing layout.
function StandardBlogItem({ post }) {
  const date = post.date?.start_date || post.createdTime

  return (
    <article className='mb-6'>
      <SmartLink href={post?.href} className='no-underline block group'>
        <div className='border-2 border-[#0284c7] rounded-sm shadow-[4px_4px_0px_0px_#0284c7] bg-[#ffffff] dark:bg-slate-800 p-5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_#0284c7] active:translate-y-0 active:shadow-[2px_2px_0px_0px_#0284c7] transition-all'>
          <div className='text-sm font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 font-mono'>
            {date?.slice(0, 10)}
          </div>

          <h2 className='rixi-reading-title text-xl font-black text-slate-900 dark:text-slate-100 group-hover:text-[#0284c7] transition-colors mb-2'>
            {post.title}
          </h2>

          {post.summary && (
            <p className='rixi-reading rixi-reading-summary text-sm text-slate-600 dark:text-slate-400 font-semibold leading-relaxed line-clamp-2 mb-3'>
              {post.summary}
            </p>
          )}

          <div className='flex flex-wrap items-center gap-2 text-sm font-black uppercase tracking-wider'>
            {post.category && (
              <SmartLink href={`/category/${post.category}`}>
                <span className='inline-block border-2 border-[#0284c7] rounded-sm shadow-[1px_1px_0px_0px_#0284c7] px-2 py-0.5 text-sm text-[#0284c7] bg-[#fde68a] hover:bg-[#0284c7] hover:text-white transition-colors'>
                  {post.category}
                </span>
              </SmartLink>
            )}
            <TwikooCommentCount
              post={post}
              className='text-slate-400 dark:text-slate-500'
            />
          </div>
        </div>
      </SmartLink>
    </article>
  )
}

export default function BlogItem({ post }) {
  const router = useRouter()
  const isHomeList = router.pathname === '/' || router.pathname?.startsWith('/page/')
  if (!isHomeList) return <StandardBlogItem post={post} />
  const date = post.date?.start_date || post.createdTime
  const cover = post.pageCover
  const thumbnail = post.pageCoverThumbnail

  return (
    <article className='mb-6'>
      <div className='relative group flex items-center gap-3 sm:gap-4 border-2 border-[#0284c7] rounded-sm shadow-[4px_4px_0px_0px_#0284c7] bg-[#ffffff] dark:bg-slate-800 p-4 sm:p-5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_0px_#0284c7] active:translate-y-0 active:shadow-[2px_2px_0px_0px_#0284c7] transition-all'>
        {/* One stretched article link; category and comments remain separate links. */}
        <SmartLink href={post?.href} aria-label={post.title} className='absolute inset-0 z-10 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284c7]' />
        <div className='flex-1 min-w-0'>
          <div className='flex flex-wrap items-center gap-x-2 gap-y-1 mb-2 text-sm font-black'>
            <time dateTime={date?.slice(0, 10)} className='shrink-0 whitespace-nowrap text-slate-500 dark:text-slate-400 tracking-wider font-mono'>
              {date?.slice(0, 10)}
            </time>
            {post.category && (
              <SmartLink href={`/category/${post.category}`} className='relative z-20 max-w-full no-underline'>
                <span
                  className='inline-flex items-center border-2 border-[#0284c7] rounded-sm shadow-[1px_1px_0px_0px_#0284c7] px-1.5 py-0.5 font-black text-[#0284c7] bg-[#fde68a] hover:bg-[#0284c7] hover:text-white uppercase tracking-normal transition-colors break-words'
                  style={{ fontSize: '0.8125rem', lineHeight: '1.2' }}
                >
                  {post.category}
                </span>
              </SmartLink>
            )}
            <TwikooCommentCount post={post} className='relative z-20 text-sm text-slate-400 dark:text-slate-500' />
          </div>

          <h2 className='rixi-reading-title text-xl font-black text-slate-900 dark:text-slate-100 group-hover:text-[#0284c7] transition-colors mb-2 break-words'>
            {post.title}
          </h2>

          {post.summary && (
            <p className='rixi-reading rixi-reading-summary text-sm text-slate-600 dark:text-slate-400 font-semibold leading-relaxed line-clamp-2'>
              {post.summary}
            </p>
          )}
        </div>
        {(thumbnail || cover) && <CoverPreview key={thumbnail || cover} thumbnail={thumbnail} cover={cover} />}
      </div>
    </article>
  )
}
