import { siteConfig } from '@/lib/config'
import AnalyticsBusuanzi from '@/components/AnalyticsBusuanzi'
import PoweredBy from '@/components/PoweredBy'

export default function Footer(props) {
  const configuredAuthor = siteConfig('AUTHOR')
  const author = /^sunmrc$/i.test(String(configuredAuthor).trim()) ? 'Sunmrc' : configuredAuthor
  return (
    <footer className='border-t-4 border-[#0284c7] mt-16 bg-white dark:bg-slate-800'>
      <div className='max-w-6xl mx-auto px-14 md:px-6 py-4 md:py-6 flex flex-col md:flex-row md:flex-wrap md:justify-between items-center gap-y-1.5 text-center md:text-left text-sm font-black text-[#0284c7] normal-case tracking-wider'>
        <span>
          {'\u00A9'} {new Date().getFullYear()} {author}
        </span>
        <span className='md:hidden text-slate-500 dark:text-slate-400 font-semibold normal-case tracking-normal'>
          Powered by <a href='https://github.com/notionnext-org/NotionNext' className='underline'>NotionNext</a>
        </span>
        <span className='hidden md:flex text-slate-500 dark:text-slate-400 font-semibold normal-case tracking-normal items-center gap-x-2'>
          <PoweredBy />
          <span className='text-slate-300 dark:text-slate-600'>|</span>
          <a
            href='https://github.com/govmoe/XuHome-Theme'
            target='_blank'
            rel='noopener noreferrer'
            className='text-slate-400 dark:text-slate-500 hover:text-[#0284c7] transition-colors no-underline'
          >
            XuHome Theme
          </a>
          <span className='text-slate-300 dark:text-slate-600'>|</span>
          <AnalyticsBusuanzi />
        </span>
      </div>
    </footer>
  )
}
