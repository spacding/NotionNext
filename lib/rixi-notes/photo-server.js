import { get, put, list, del } from '@vercel/blob'
import { MAX_PHOTO_BYTES, PHOTO_PREFIX, photoPath, photoCandidates, safePhotoType } from './photo-core.mjs'

// Fetch only an allowlisted HTTPS CDN URL returned by X; never follow redirects.
async function fetchPhoto(source) {
  const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(10000), cache: 'no-store' })
  if (!response.ok || !response.body) return null
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_PHOTO_BYTES) { await reader.cancel(); return null }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const buffer = Buffer.concat(chunks, total)
  const type = safePhotoType(buffer)
  return type ? { buffer, type } : null
}
export async function mirrorPhotos(posts, raw, media, previous) {
  const candidates = photoCandidates(posts, raw, media)
  const seen = new Map()
  const previousPhotos = new Map((previous?.posts || []).flatMap(p => Array.isArray(p.photos) ? p.photos : []).map(p => [p.key, p.contentType]))
  const unique = [...new Map(candidates.flatMap(p => p.photos).map(p => [p.key, p])).values()]
  // Limit concurrency and total time; photo failures must not prevent text synchronization.
  const deadline = Date.now() + 120000
  for (let i = 0; i < unique.length && Date.now() < deadline; i += 4) {
    await Promise.all(unique.slice(i,i+4).map(async photo => {
      const path = photoPath(photo.key)
      try {
        const known = previousPhotos.get(photo.key)
        if (known && ['image/jpeg','image/png','image/webp'].includes(known)) {
          seen.set(photo.key, known)
          return
        }
        const fetched = await fetchPhoto(photo.source)
        if (!fetched) return
        await put(path, fetched.buffer, { access:'private', addRandomSuffix:false, allowOverwrite:true, contentType:fetched.type, cacheControlMaxAge:300 })
        seen.set(photo.key, fetched.type)
      } catch {
        console.warn('[rixi-x] photo mirror skipped')
      }
    }))
  }
  return candidates.map(post => {
    const photos = post.photos.flatMap(({ source, ...photo }) => {
      const contentType = seen.get(photo.key)
      return contentType ? [{ ...photo, contentType, src:'/api/x-auth/photo?key=' + photo.key }] : []
    })
    return { ...post, photos }
  })
}
export async function readPhoto(key) {
  const path = photoPath(key)
  return path ? get(path, { access:'private' }) : null
}
export async function prunePhotos(posts) {
  const keep = new Set(posts.flatMap(p => (p.photos || []).map(x => photoPath(x.key))).filter(Boolean))
  // This prefix is dedicated to this feature; never list or delete the token or snapshot objects.
  let cursor
  for (let page=0; page<4; page++) {
    const result = await list({ prefix: PHOTO_PREFIX, limit: 200, ...(cursor ? {cursor} : {}) })
    const stale = result.blobs.map(b => b.pathname).filter(path => path === photoPath(path.slice(PHOTO_PREFIX.length)) && !keep.has(path))
    if (stale.length) await del(stale)
    if (!result.hasMore || !result.cursor) break
    cursor = result.cursor
  }
}
