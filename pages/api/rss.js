import BLOG from '@/blog.config'
import { fetchGlobalAllData } from '@/lib/db/SiteDataApi'
import { buildRssFeeds } from '@/lib/utils/rss'
import { siteConfig } from '@/lib/config'

/**
 * In-memory RSS cache to avoid regenerating on every request.
 * Survives across ISR revalidations within the same serverless instance.
 */
let rssCache = {
  xml: null,
  atomXml: null,
  json: null,
  updatedAt: 0
}

const CACHE_TTL_MS = 10 * 60 * 1000 // 10 minutes
let refreshPromise

function isCacheFresh() {
  return rssCache.xml && Date.now() - rssCache.updatedAt < CACHE_TTL_MS
}

/**
 * Generate RSS feed content from site data.
 * Reuses the same data pipeline as the homepage getStaticProps.
 */
async function generateRssContent() {
  const locale = BLOG.LANG
  const pageId = BLOG.NOTION_PAGE_ID

  const props = await fetchGlobalAllData({
    from: 'rss-api', pageId, locale, requireAvailableData: true
  })
  if (!props || !Array.isArray(props.allPages)) return null

  // Preserve the configured feed length and list new publications first.
  const count = siteConfig('LATEST_POST_COUNT', 6, props.NOTION_CONFIG)
  const latestPosts = props.allPages
    .filter(p => p.type === 'Post' && p.status === 'Published')
    .sort((a, b) => {
      const dateA = new Date(a.publishDay || a.publishDate || 0)
      const dateB = new Date(b.publishDay || b.publishDate || 0)
      return dateB - dateA
    })
    .slice(0, count)

  if (latestPosts.length === 0) return null
  return buildRssFeeds({ ...props, latestPosts })
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method Not Allowed' })
  }

  try {
    if (!isCacheFresh()) {
      if (!refreshPromise) {
        refreshPromise = generateRssContent().finally(() => { refreshPromise = null })
      }
      const content = await refreshPromise
      if (content) {
        rssCache = {
          ...content,
          updatedAt: Date.now()
        }
      }
    }

    if (!rssCache.xml) {
      return res.status(503).json({ message: 'RSS feed not available' })
    }

    const format = req.query.format || 'rss'

    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=600')

    if (format === 'atom') {
      res.setHeader('Content-Type', 'application/atom+xml; charset=utf-8')
      return res.status(200).send(rssCache.atomXml)
    }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      return res.status(200).send(rssCache.json)
    }

    // Default: RSS 2.0
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8')
    return res.status(200).send(rssCache.xml)
  } catch (error) {
    console.error('[RSS API] Error generating feed:', error)
    return res.status(500).json({ message: 'Failed to generate RSS feed' })
  }
}
