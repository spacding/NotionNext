// Presentation only. Keep authored URLs; remove only positively identified
// photo-attachment links from the same post. Older snapshots lack entities,
// so unknown short URLs are intentionally retained rather than guessed.
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"'，。！？；：、（）【】《》\p{Script=Han}]+/giu

export function safeLink(value) {
  if (typeof value !== 'string' || !value || value.length > 4096) return null
  try {
    const url = new URL(/^www\./i.test(value) ? 'https://' + value : value)
    if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null
    return url.href
  } catch { return null }
}

function isOwnPhotoUrl(value, postId) {
  try {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      !['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(url.hostname)) return false
    const match = url.pathname.match(/^(?:\/[A-Za-z0-9_]+|\/i\/web)\/status\/(\d+)\/photo\/\d+\/?$/)
    return Boolean(match && match[1] === postId)
  } catch { return false }
}

export function normalizePostLinks(post, text) {
  const seen = new Map()
  const photoKeys = new Set((Array.isArray(post?.attachments?.media_keys) ? post.attachments.media_keys : [])
    .filter(key => typeof key === 'string' && /^3_\d+$/.test(key)))
  // Long-post entities correspond to the long text; ordinary entities can
  // still carry an attachment URL if the same URL occurs in that text.
  const entities = [
    ...(Array.isArray(post?.note_tweet?.entities?.urls) ? post.note_tweet.entities.urls : []),
    ...(Array.isArray(post?.entities?.urls) ? post.entities.urls : [])
  ]
  for (const item of entities) {
    const url = item?.url
    if (typeof url !== 'string' || !text.includes(url) || !safeLink(url)) continue
    const href = safeLink(item.expanded_url) || safeLink(url)
    const media = photoKeys.has(item.media_key) || isOwnPhotoUrl(item.expanded_url, post.id)
    if (!seen.has(url) || media) seen.set(url, { url, href, ...(media ? { media: true } : {}) })
  }
  return [...seen.values()].slice(0, 100)
}

function token(raw, known) {
  if (known.has(raw)) return { url: raw, tail: '' }
  const tail = raw.match(/[.,!?;:]+$/)?.[0] || ''
  return { url: tail ? raw.slice(0, -tail.length) : raw, tail }
}

export function noteDisplayParts(text, links = [], postId) {
  if (typeof text !== 'string') return []
  const known = new Map((Array.isArray(links) ? links : [])
    .filter(link => typeof link?.url === 'string' && safeLink(link.url))
    .map(link => [link.url, link]))
  let removed = false
  let cleaned = text.replace(URL_PATTERN, raw => {
    const { url, tail } = token(raw, known)
    if (known.get(url)?.media === true || isOwnPhotoUrl(url, postId)) {
      removed = true
      return tail
    }
    return raw
  })
  if (removed) {
    cleaned = cleaned.split('\n').map(line => line.replace(/[ \t]+$/g, '').replace(/[ \t]+(?=[，。！？；：、])/g, '')).join('\n')
      .replace(/\n{3,}/g, '\n\n').trim()
  }
  const parts = []
  let start = 0
  for (const match of cleaned.matchAll(URL_PATTERN)) {
    const raw = match[0]
    const { url, tail } = token(raw, known)
    const href = safeLink(known.get(url)?.href) || safeLink(url)
    if (!href) continue
    if (match.index > start) parts.push({ text: cleaned.slice(start, match.index) })
    parts.push({ text: known.has(url) ? href : url, href })
    if (tail) parts.push({ text: tail })
    start = match.index + raw.length
  }
  if (start < cleaned.length) parts.push({ text: cleaned.slice(start) })
  return parts
}

export function noteDisplayText(text, links = [], postId) {
  return noteDisplayParts(text, links, postId).map(part => part.text).join('')
}

export function normalizePublicMetrics(metrics) {
  const counts = {}
  for (const [key, source] of [['likes','like_count'], ['replies','reply_count'], ['bookmarks','bookmark_count']]) {
    const count = metrics?.[source]
    if (Number.isSafeInteger(count) && count >= 0) counts[key] = count
  }
  return counts
}

export function metricText(count) {
  return Number.isSafeInteger(count) && count >= 0 ? String(count) : '—'
}
