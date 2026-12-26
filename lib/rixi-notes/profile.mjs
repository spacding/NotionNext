import { safePhotoType } from './photo-core.mjs'

export const MAX_AVATAR_BYTES = 131072
export function profileName(value) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0,100) : null
}
export function avatarSource(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname !== 'pbs.twimg.com' || url.port ||
      url.username || url.password || !/^\/profile_images\/\d+\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname)) return null
    url.search = ''
    url.hash = ''
    return url.href
  } catch { return null }
}
export async function mirrorAvatar(value, fetcher = fetch) {
  const url = avatarSource(value)
  if (!url) return null
  try {
    const response = await fetcher(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(6000) })
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_AVATAR_BYTES) return null
    const reader = response.body.getReader()
    const chunks = []
    let total = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        total += value.byteLength
        if (total > MAX_AVATAR_BYTES) { await reader.cancel(); return null }
        chunks.push(value)
      }
    } finally { reader.releaseLock() }
    const bytes = Buffer.concat(chunks,total)
    const type = safePhotoType(bytes)
    return type ? { type, base64: bytes.toString('base64') } : null
  } catch { return null }
}
export function snapshotAvatar(profile) {
  const avatar = profile?.avatar
  if (typeof avatar?.base64 !== 'string' || !avatar.base64 || avatar.base64.length > Math.ceil(MAX_AVATAR_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(avatar.base64)) return null
  const bytes = Buffer.from(avatar.base64,'base64')
  if (bytes.length > MAX_AVATAR_BYTES || safePhotoType(bytes) !== avatar.type) return null
  return { bytes, type: avatar.type }
}
export function publicProfile(profile) {
  const name = profileName(profile?.name)
  if (!name) return undefined
  return { name, hasAvatar: Boolean(snapshotAvatar(profile)) }
}
