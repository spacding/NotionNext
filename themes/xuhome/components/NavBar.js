import { useState } from 'react'
import Image from 'next/image'
import { siteConfig } from '@/lib/config'
import { useGlobal } from '@/lib/global'
import SmartLink from '@/components/SmartLink'
import { useRouter } from 'next/router'
import CONFIG from '../config'
import MenuItemDrop from './MenuItemDrop'
import DarkModeToggle from './DarkModeToggle'
import MobileMenu from './MobileMenu'

export default function NavBar(props) {
  const { categoryOptions, tagOptions, customNav, customMenu } = props
  const { locale } = useGlobal()
  const router = useRouter()
  const path = router.asPath?.split('?')[0] || '/'
  const [mobileOpen, setMobileOpen] = useState(false)

  const defaultLinks = [
    { id: 1, name: 'Home', href: '/', show: true },
    {
      id: 2,
      name: locale.NAV.ARCHIVE || 'Archive',
      href: '/archive',
      show: siteConfig('XUHOME_MENU_ARCHIVE', true, CONFIG)
    },
    {
      id: 3,
      name: locale.COMMON.TAGS || 'Tags',
      href: '/tag',
      show:
        siteConfig('XUHOME_MENU_TAG', true, CONFIG) && tagOptions?.length > 0
    },
    {
      id: 4,
      name: locale.NAV.SEARCH || 'Search',
      href: '/search',
      show: siteConfig('XUHOME_MENU_SEARCH', true, CONFIG)
    }
  ].filter(l => l.show !== false)

  let links = defaultLinks
  if (Array.isArray(customNav) && customNav.length > 0) {
    links = links.concat(
      customNav.map((item, i) => ({ ...item, id: `nav-${i}` }))
    )
  }
  if (
    siteConfig('CUSTOM_MENU') &&
    Array.isArray(customMenu) &&
    customMenu.length > 0
  ) {
    links = customMenu
  }

  // Place the short-notes entry immediately after the existing
  // archive group, without changing the production Notion menu.
  const notesMenu = { id: 'rixi-notes', name: '只言片语', href: '/notes', icon: 'fas fa-comment-dots' }
  if (!links.some(link => (link.href || link.url) === notesMenu.href)) {
    const archiveIndex = links.findIndex(link =>
      (link.name || link.title) === '往期整理' ||
      (link.href || link.url) === '/archive' ||
      link.subMenus?.some(sub => (sub.href || sub.url) === '/archive')
    )
    const insertAt = archiveIndex >= 0 ? archiveIndex + 1 : 0
    links = [...links.slice(0, insertAt), notesMenu, ...links.slice(insertAt)]
  } else {
    links = links.map(link =>
      (link.href || link.url) === notesMenu.href && !link.icon
        ? { ...link, icon: notesMenu.icon }
        : link
    )
  }

  // Use a friends glyph rather than a generic link for the dedicated menu.
  links = links.map(link => /^\/friends\/?$/.test((link.href || link.url || '').split(/[?#]/)[0])
    ? { ...link, icon: 'fas fa-user-friends' }
    : link
  )

  return (
    <header className='sticky top-0 z-50 bg-white dark:bg-slate-800 border-b-4 border-[#0284c7] px-4 py-2 shadow-[0px_4px_0px_0px_rgba(2,132,199,0.2)] relative'>
      <div className='max-w-6xl mx-auto flex items-center gap-2'>
        <SmartLink
          href='/'
          aria-label={siteConfig('TITLE') || 'Home'}
          className='flex items-center gap-2 text-[#0284c7] hover:opacity-80 transition-opacity shrink-0 no-underline'
        >
          <Image
            src='/rixi-logo.png'
            alt=''
            width={36}
            height={36}
            priority
            unoptimized
            className='w-9 h-9 shrink-0 rounded-sm object-contain'
          />
          <span className='font-black uppercase tracking-widest text-base whitespace-nowrap'>
            {siteConfig('TITLE') || '日汐博客'}
          </span>
        </SmartLink>

        <nav className='hidden sm:flex flex-wrap items-center gap-1.5'>
          {links.map(link => (
            <MenuItemDrop key={link.id || link.name} link={link} />
          ))}
        </nav>

        <div className='hidden sm:block ml-auto'>
          <DarkModeToggle />
        </div>

        <div className='flex sm:hidden items-center gap-1.5 ml-auto'>
          <DarkModeToggle />
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className='w-8 h-8 flex items-center justify-center border-2 border-[#0284c7] rounded-sm font-black text-sm shadow-[2px_2px_0px_0px_#0284c7] bg-[#ffffff] dark:bg-slate-700 text-[#0284c7] hover:bg-[#fde68a] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all'
          >
            <span
              className={
                mobileOpen
                  ? 'rotate-90 transition-transform duration-200'
                  : 'transition-transform duration-200'
              }
            >
              {mobileOpen ? '\u2715' : '\u2630'}
            </span>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <MobileMenu links={links} onClose={() => setMobileOpen(false)} />
      )}
    </header>
  )
}
