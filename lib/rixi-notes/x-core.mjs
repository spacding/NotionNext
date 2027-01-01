import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { normalizePostLinks, normalizePublicMetrics } from './note-display.mjs'

export const SITE = 'https://blog.sunmrc.com'
export const REDIRECT = SITE + '/api/x-auth/callback'
export const HANDLE = 'sunmrcln0l'
export const SCOPES = 'tweet.read users.read offline.access'
export const MAX_POSTS = 25
export const random = () => randomBytes(32).toString('base64url')

export function equal(a, b) {
  return typeof a === 'string' && typeof b === 'string' &&
    timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}

function key(secret) {
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) throw new Error('Missing encryption key')
  return Buffer.from(secret, 'hex')
}

export function seal(data, secret) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), ciphertext].map(b => b.toString('base64url')).join('.')
}
export function open(value, secret) {
  const parts = value.split('.')
  if (parts.length !== 3) throw new Error('Invalid envelope')
  const [iv, tag, ciphertext] = parts.map(s => Buffer.from(s, 'base64url'))
  const cipher = createDecipheriv('aes-256-gcm', key(secret), iv)
  cipher.setAuthTag(tag)
  return JSON.parse(Buffer.concat([cipher.update(ciphertext), cipher.final()]).toString('utf8'))
}
export function authorizeUrl(clientId, state, verifier) {
  const url = new URL('https://x.com/i/oauth2/authorize')
  url.search = new URLSearchParams({
    response_type: 'code', client_id: clientId, redirect_uri: REDIRECT,
    scope: SCOPES, state, code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256'
  }).toString()
  return url.toString()
}
// Derive an attribution only from data the owner's own timeline already exposes.
// No expansion or lookup of another user's profile/post is requested. No guessed
// username is attached to an unknown reply/reference.
function referenceAuthor(post, kind, reference, ownerId) {
  const valid = value => typeof value === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(value)
  const text = post.note_tweet?.text || post.text || ''
  if (kind === 'reply') {
    if (post.in_reply_to_user_id === ownerId) return HANDLE
    if (typeof post.in_reply_to_user_id !== 'string') return null
    const entities = [post.note_tweet?.entities, post.entities]
    const names = new Set(entities.flatMap(e => Array.isArray(e?.mentions) ? e.mentions : [])
      .filter(m => m?.id === post.in_reply_to_user_id && valid(m.username) &&
        typeof text === 'string' && new RegExp('(?:^|[^A-Za-z0-9_])@' + m.username + '(?![A-Za-z0-9_])', 'i').test(text))
      .map(m => m.username.toLowerCase()))
    return names.size === 1 ? [...names][0] : null
  }
  if (kind === 'repost') {
    // X generates the RT prefix for a confirmed retweeted reference.
    // Never infer it for an original post or an arbitrary authored mention.
    const prefix = typeof post.text === 'string' && post.text.match(/^RT @([A-Za-z0-9_]{1,15}):(?:\s|$)/)
    return prefix ? prefix[1] : null
  }
  if (kind === 'quote' && reference) {
    const entities = [post.note_tweet?.entities, post.entities]
    const names = new Set()
    for (const e of entities.flatMap(e => Array.isArray(e?.urls) ? e.urls : [])) {
      if (typeof e?.url !== 'string' || typeof text !== 'string' || !text.includes(e.url)) continue
      try {
        const u = new URL(e.expanded_url)
        if (u.protocol !== 'https:' || u.username || u.password || u.port ||
          !['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(u.hostname)) continue
        const match = u.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,24})\/?$/)
        if (match && match[2] === reference.id && match[1].toLowerCase() !== 'i') names.add(match[1].toLowerCase())
      } catch { /* unknown attribution stays absent */ }
    }
    return names.size === 1 ? [...names][0] : null
  }
  return null
}

// By default keep the established original-only behavior. Activity is an explicit opt-in.
export function normalizePosts(data, ownerId, { includeActivity = false, limit = MAX_POSTS } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 3200) throw new Error('Invalid normalization limit')
  const seen = new Set()
  return (data || []).flatMap(post => {
    if (!post || post.author_id !== ownerId || !/^\d{1,24}$/.test(post.id || '') ||
      seen.has(post.id) || typeof post.created_at !== 'string' ||
      !Number.isFinite(Date.parse(post.created_at))) return []
    const refs = post.referenced_tweets
    if (refs != null && !Array.isArray(refs)) return []
    const references = refs || []
    let kind = 'original'
    if (references.length || post.in_reply_to_user_id) {
      if (!includeActivity || !references.length ||
        references.some(ref => !['replied_to','retweeted','quoted'].includes(ref?.type) ||
          typeof ref.id !== 'string' || !/^\d{1,24}$/.test(ref.id) || ref.id === post.id)) return []
      const types = new Set(references.map(ref => ref.type))
      if (types.size !== references.length || types.has('retweeted') && types.size > 1) return []
      kind = types.has('retweeted') ? 'repost' : types.has('replied_to') ? 'reply' : 'quote'
      if (post.in_reply_to_user_id && kind !== 'reply') return []
    }
    const authoredUrl = 'https://x.com/' + HANDLE + '/status/' + post.id
    const reference = kind === 'repost' ? references.find(ref => ref.type === 'retweeted') :
      kind === 'quote' ? references.find(ref => ref.type === 'quoted') : null
    const referenceUrl = reference ? 'https://x.com/i/web/status/' + reference.id : null
    const author = referenceAuthor(post, kind, reference, ownerId)
    const base = { id: post.id, date: post.created_at.slice(0, 10), createdAt: post.created_at, ...(author ? { referenceAuthor: author } : {}) }
    if (kind === 'repost') {
      // A repost's text, metrics, media and author may represent someone else.
      // Keep only the owner's action and a navigational link. Do not retain the payload.
      seen.add(post.id)
      return [{ ...base, kind, text: '', sourceUrl: referenceUrl, referenceUrl }]
    }
    const text = post.note_tweet?.text || post.text
    if (typeof text !== 'string' || !text.trim()) return []
    seen.add(post.id)
    const links = normalizePostLinks(post, text)
    const metrics = normalizePublicMetrics(post.public_metrics)
    return [{ ...base, ...(kind !== 'original' ? { kind } : {}), text, sourceUrl: authoredUrl,
      ...(referenceUrl ? { referenceUrl } : {}),
      ...(links.length ? { links } : {}), ...(Object.keys(metrics).length ? { metrics } : {}) }]
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
}

