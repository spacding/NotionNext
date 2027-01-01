import { get, head, put, BlobNotFoundError } from '@vercel/blob'
import { createSnapshotStore } from './snapshot-store.mjs'
import { HANDLE, MAX_POSTS, REDIRECT, open, seal } from './x-core.mjs'

import { profileName, mirrorAvatar } from './profile.mjs'

const AUTH = 'rixi/x-auth-v1.json'
const API = 'https://api.x.com/2/'
const OPTIONS = { access: 'private', addRandomSuffix: false, contentType: 'application/json' }
export function configured() {
  return process.env.VERCEL_ENV === 'production' && Boolean(process.env.X_CLIENT_ID &&
    process.env.X_CLIENT_SECRET && process.env.X_NOTES_KEY && process.env.BLOB_STORE_ID)
}
export function activityEnabled() {
  return active() && process.env.X_ACTIVITY_ENABLED === '1'
}
export function active() {
  return configured() && process.env.X_SYNC_ENABLED === '1'
}
async function read(path) {
  const result = await get(path, { access: 'private', useCache: false })
  if (!result) return null
  if (result.statusCode !== 200 || !result.stream) throw new Error('Storage unavailable')
  return { value: await new Response(result.stream).json(), etag: result.blob.etag }
}
async function write(path, value, etag) {
  return put(path, JSON.stringify(value), { ...OPTIONS, ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}) })
}
export async function readAuth() {
  const entry = await read(AUTH)
  if (!entry) return null
  return { etag: entry.etag, value: open(entry.value.envelope, process.env.X_NOTES_KEY) }
}
export async function saveAuth(value, etag) {
  return write(AUTH, { envelope: seal(value, process.env.X_NOTES_KEY) }, etag)
}
const snapshots = createSnapshotStore({ get, head, put, isNotFound: error => error instanceof BlobNotFoundError })
export const { readPosts, savePosts } = snapshots
async function xFetch(path, token, params = {}, allowMissingMedia = false) {
  const url = new URL(path, API)
  url.search = new URLSearchParams(params).toString()
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!response.ok) {
    const err = new Error('X request failed')
    err.status = response.status
    throw err
  }
  const result = await response.json()
  if (result.errors?.length && !(allowMissingMedia && Array.isArray(result.data) && result.errors.every(error => ['media','media_key'].includes(error.resource_type) || error.parameter === 'attachments.media_keys'))) throw new Error('X returned partial results')
  return result
}
export async function exchange(params) {
  const auth = Buffer.from(process.env.X_CLIENT_ID + ':' + process.env.X_CLIENT_SECRET).toString('base64')
  const response = await fetch(API + 'oauth2/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, ...(params.grant_type === 'authorization_code' ? { redirect_uri: REDIRECT } : {}) }),
    signal: AbortSignal.timeout(15000), cache: 'no-store'
  })
  if (!response.ok) {
    const err = new Error('X authorization failed')
    err.status = response.status
    throw err
  }
  const result = await response.json()
  if (typeof result.access_token !== 'string' || typeof result.refresh_token !== 'string') throw new Error('Incomplete authorization')
  const scopes = (result.scope || '').split(/\s+/)
  if (!['tweet.read','users.read','offline.access'].every(scope => scopes.includes(scope))) throw new Error('Missing scope')
  return { accessToken: result.access_token, refreshToken: result.refresh_token,
    expiresAt: Date.now() + Number(result.expires_in || 0) * 1000 }
}
export async function owner(token, { includeProfile = false } = {}) {
  const { data } = await xFetch('users/me', token, { 'user.fields': includeProfile ? 'protected,profile_image_url' : 'protected' })
  if (!data || data.username?.toLowerCase() !== HANDLE.toLowerCase() ||
    data.protected !== false || !/^\d+$/.test(data.id || '')) throw new Error('Not the public owner account')
  if (!includeProfile) return data.id
  const name = profileName(data.name)
  const avatar = name ? await mirrorAvatar(data.profile_image_url) : null
  return { id: data.id, ...(name ? { profile: { name, ...(avatar ? { avatar } : {}) } } : {}) }
}
export async function recent(token, ownerId) {
  let photos = process.env.X_MEDIA_ENABLED === '1'
  const includeActivity = activityEnabled()
  const base = {
    max_results: String(MAX_POSTS), ...(includeActivity ? {} : { exclude: 'retweets,replies' }),
    'tweet.fields': 'author_id,created_at,referenced_tweets,in_reply_to_user_id,note_tweet,public_metrics,entities'
  }
  const path = 'users/' + ownerId + '/tweets'
  let result
  try {
    result = await xFetch(path, token, photos ? { ...base,
      'tweet.fields': base['tweet.fields'] + ',attachments',
      expansions:'attachments.media_keys', 'media.fields':'media_key,type,url,width,height,alt_text'
    } : base, photos)
  } catch (err) {
    // Only a definitive invalid media query or partial result can fall back.
    // Do not retry credit, permission, authentication, quota, or transport failures.
    if (!photos || (err?.status !== 400 && err?.message !== 'X returned partial results')) throw err
    console.warn('[rixi-x] media expansion rejected; using text-only timeline', Number.isInteger(err?.status) ? err.status : 0)
    photos = false
    result = await xFetch(path, token, base)
  }
  if (result.data !== undefined && !Array.isArray(result.data)) throw new Error('Unexpected response')
  if (!result.data && result.meta?.result_count !== 0) throw new Error('No verified result')
  return { data: result.data || [], media: photos ? result.includes?.media || [] : [], photos, includeActivity }
}


// Archive transport is called only from an authenticated, bounded production job.
// It reuses the verified owner's OAuth read-only token.
export async function archivePage(token, ownerId, options) {
  if (!active() || !process.env.X_COMPLIANCE_BEARER) throw new Error('Archive not enabled')
  const { maxResults, sinceId, untilId, paginationToken, includeMedia, includeActivity } = options
  if (!/^\d{1,24}$/.test(ownerId) || !Number.isInteger(maxResults) || maxResults < 5 || maxResults > 25 ||
      [sinceId,untilId].some(id=>id != null && !/^\d{1,24}$/.test(id)) ||
      paginationToken != null && (typeof paginationToken !== 'string' || paginationToken.length>4096))
    throw new Error('Invalid archive pagination parameters')
  const params = {
    max_results:String(maxResults), ...(includeActivity ? {} : {exclude:'retweets,replies'}),
    'tweet.fields':'author_id,created_at,referenced_tweets,in_reply_to_user_id,note_tweet,public_metrics,entities,withheld,community_id,scopes' + (includeMedia?',attachments':''),
    ...(sinceId ? {since_id:sinceId} : {}), ...(untilId ? {until_id:untilId} : {}),
    ...(paginationToken ? {pagination_token:paginationToken} : {}),
    ...(includeMedia ? {expansions:'attachments.media_keys','media.fields':'media_key,type,url,width,height,alt_text'} : {})
  }
  // No fallback, extra reference expansion or retry: each page is a charged read.
  const result=await xFetch('users/'+ownerId+'/tweets',token,params,includeMedia)
  if (result.data===undefined && result.meta?.result_count!==0) throw new Error('No verified archive result')
  const data=(result.data||[]).map(post=>({ ...post,
    ...(post.referenced_tweets==null && Array.isArray(post.referenced_posts)?{referenced_tweets:post.referenced_posts}:{}),
    ...(post.note_tweet==null && post.note_post?{note_tweet:post.note_post}:{}) }))
  return {data,media:includeMedia?result.includes?.media||[]:[],meta:result.meta}
}
