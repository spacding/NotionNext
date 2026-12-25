import { siteConfig } from '@/lib/config'
import CONFIG from '../config'

export default function HeroSection() {
  // The homepage uses the current site BIO as its single, static headline.
  const heroTitle = siteConfig('BIO') ||
    siteConfig('XUHOME_HERO_BIO', '', CONFIG) ||
    siteConfig('TITLE')

  return (
    <div className='mb-8'>
      {heroTitle && (
        <h1
          className='break-words text-xl font-semibold leading-relaxed sm:text-2xl lg:text-3xl'
          style={{ color: 'var(--xuhome-hero-title-active)' }}
        >
          {heroTitle}
        </h1>
      )}

      <div
        className='mt-6 border-b-[3px]'
        style={{ borderColor: 'var(--xuhome-hero-title-active)' }}
      />
    </div>
  )
}
