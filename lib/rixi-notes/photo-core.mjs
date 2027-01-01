import { freshSnapshot } from './sync-policy.mjs'
// Safe, bounded photo metadata for the author's already-filtered public posts.
export const PHOTO_KEY = /^3_\d{1,24}$/
export const MAX_PHOTO_BYTES = 1572864
export const PHOTO_PREFIX = 'rixi/x-photos-v1/'
export function photoPath(key) {
  return typeof key === 'string' && PHOTO_KEY.test(key) ? PHOTO_PREFIX + key : null
}
export function photoSource(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname !== 'pbs.twimg.com' || url.port ||
      url.username || url.password || !/^\/media\/[A-Za-z0-9_-]+(?:\.(?:jpg|jpeg|png|webp))?$/.test(url.pathname)) return null
    // Request a bounded CDN variant, with no arbitrary query parameters.
    const format = url.pathname.match(/\.(jpg|jpeg|png|webp)$/)?.[1] || url.searchParams.get('format') || 'jpg'
    if (!['jpg','jpeg','png','webp'].includes(format)) return null
    url.pathname = url.pathname.replace(/\.(?:jpg|jpeg|png|webp)$/, '')
    url.search = new URLSearchParams({ format: format === 'jpeg' ? 'jpg' : format, name: 'medium' }).toString()
    url.hash = ''
    return url.toString()
  } catch { return null }
}
export function photoCandidates(posts, raw, media) {
  const byId = new Map((Array.isArray(raw) ? raw : []).map(p => [p.id, p]))
  const byKey = new Map((Array.isArray(media) ? media : []).filter(m => m?.type === 'photo' && photoPath(m.media_key)).map(m => [m.media_key, m]))
  return posts.map(post => {
    const keys = post.kind === 'repost' ? [] : byId.get(post.id)?.attachments?.media_keys
    const photos = [...new Set(Array.isArray(keys) ? keys : [])].slice(0, 4).flatMap(key => {
      const m = byKey.get(key)
      const source = photoSource(m?.url)
      if (!source) return []
      const dimension = v => Number.isInteger(v) && v > 0 && v <= 20000 ? v : undefined
      return [{ key, source, width: dimension(m.width), height: dimension(m.height),
        alt: typeof m.alt_text === 'string' ? m.alt_text.slice(0, 1000) : '' }]
    })
    return { ...post, photos }
  })
}
export function safePhotoType(bytes) {
  if (!bytes || bytes.length < 12 || bytes.length > MAX_PHOTO_BYTES) return null
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  if ([137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v)) return 'image/png'
  if ([82,73,70,70].every((v,i) => bytes[i] === v) && [87,69,66,80].every((v,i) => bytes[i+8] === v)) return 'image/webp'
  return null
}
export function visiblePhoto(snapshot, key, now = Date.now()) {
  if (!freshSnapshot(snapshot, now)) return null
  return visiblePhotoFromPosts(snapshot.posts,key)
}
// Archive caller has independently validated every entry's compliance proof.
export function visiblePhotoFromPosts(posts,key){
  if(!photoPath(key)||!Array.isArray(posts))return null
  for (const post of posts) {
    const photo = Array.isArray(post.photos) && post.photos.find(p => p.key === key)
    if (photo && ['image/jpeg','image/png','image/webp'].includes(photo.contentType)) return photo
  }
  return null
}
