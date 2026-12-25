import { authorizeUrl, equal, HANDLE, MAX_POSTS, normalizePosts, open, random, seal, SITE } from '../../../lib/rixi-notes/x-core.mjs'
import { active, exchange, owner, readAuth, readPosts, recent, saveAuth, savePosts } from '../../../lib/rixi-notes/x-server'

import { mirrorPhotos, readPhoto, prunePhotos } from '../../../lib/rixi-notes/photo-server'
import { visiblePhoto, MAX_PHOTO_BYTES } from '../../../lib/rixi-notes/photo-core.mjs'

const COOKIE = '__Host-rixi-x-pkce'
const TEN_MINUTES = 600000
const COOKIE_OPTIONS = 'Path=/; HttpOnly; Secure; SameSite=Lax'
function security(res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('Content-Security-Policy', "default-src 'none'; form-action 'self' https://x.com; frame-ancestors 'none'; base-uri 'none'")
}
function html(res, status, message) {
  return res.status(status).setHeader('Content-Type', 'text/html; charset=utf-8').send(
    '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>只言片语 · X 授权</title><h1>只言片语 · X 授权</h1><p>' + message + '</p></html>'
  )
}
function form(res) {
  // no-referrer makes browser form POSTs serialize Origin as null.
  // Preserve the same-origin CSRF check; reveal only the origin on redirects.
  res.setHeader('Referrer-Policy', 'strict-origin')
  return html(res, 200, '仅限站长授权公开原创推文。<form method="post"><label>设置密码 <input type="password" name="setup" required autocomplete="off"></label> <button type="submit">授权 X 只读访问</button></form>')
}
function clear(res) {
  res.setHeader('Set-Cookie', COOKIE + '=; Max-Age=0; ' + COOKIE_OPTIONS)
}
function method(req, res, allowed) {
  if (allowed.includes(req.method)) return true
  res.setHeader('Allow', allowed.join(', '))
  res.status(405).end()
  return false
}
async function sync({ backfill = false } = {}) {
  let step = 'read-auth'
  let saved
  try { saved = await readAuth() } catch (err) { console.warn('[rixi-x] sync stage', step, Number.isInteger(err?.status) ? err.status : 0); throw err }
  if (!saved) return { state: 'not-authorized' }
  let state = saved.value
  let etag = saved.etag
  const now = Date.now()
  // Separate one-time lease for the owner's explicitly requested photo backfill.
  // It never resets or bypasses the normal daily cron's lease.
  if (backfill && state.mediaBackfillAttempt) return { state: 'already-attempted' }
  if (!backfill && state.lastAttempt && new Date(state.lastAttempt).toISOString().slice(0, 10) === new Date(now).toISOString().slice(0, 10)) return { state: 'already-attempted' }
  state = { ...state, ...(backfill ? { mediaBackfillAttempt: now } : { lastAttempt: now }) }
  step = 'lease'
  try { etag = (await saveAuth(state, etag)).etag } catch (err) { console.warn('[rixi-x] sync stage', step, Number.isInteger(err?.status) ? err.status : 0); throw err }
  try {
    step = 'refresh'
    if (state.expiresAt < now + 120000) {
      const tokens = await exchange({ grant_type: 'refresh_token', refresh_token: state.refreshToken })
      state = { ...state, ...tokens }
      await saveAuth(state, etag)
    }
    step = 'owner'
    if (await owner(state.accessToken) !== state.ownerId) throw new Error('Owner changed')
    step = 'timeline'
    const result = await recent(state.accessToken, state.ownerId)
    step = 'normalize'
    let posts = normalizePosts(result.data, state.ownerId)
    if (result.photos) {
      try { posts = await mirrorPhotos(posts, result.data, result.media, (await readPosts())?.value) } catch { console.warn('[rixi-x] photo mirror unavailable') }
    }
    step = 'save-snapshot'
    await savePosts({ syncedAt: new Date().toISOString(), posts })
    if (result.photos) {
      try { await prunePhotos(posts) } catch { console.warn('[rixi-x] photo cleanup deferred') }
    }
    return { state: 'synced', count: posts.length, photoCount: posts.reduce((n,p) => n + (p.photos?.length || 0), 0) }
  } catch (err) {
    console.warn('[rixi-x] sync stage', step, Number.isInteger(err?.status) ? err.status : 0, err?.message === 'X returned partial results' ? 'partial-results' : 'failed')
    // Fail closed if account visibility or authentication cannot be confirmed.
    // A transient backfill failure should not erase the already-valid daily snapshot.
    // A verified owner mismatch or protected-account result must still be hidden.
    if (!backfill || err?.message === 'Not the public owner account' || err?.message === 'Owner changed') await savePosts({ syncedAt: null, posts: [] })
    throw err
  }
}
export default async function handler(req, res) {
  security(res)
  const action = req.query.action
  if (action === 'photo') {
    if (!method(req, res, ['GET'])) return
    if (!active()) return res.status(404).end()
    try {
      const photo = visiblePhoto((await readPosts())?.value, req.query.key)
      if (!photo) return res.status(404).end()
      const file = await readPhoto(photo.key)
      if (!file || file.statusCode !== 200 || !file.stream) return res.status(404).end()
      const body = Buffer.from(await new Response(file.stream).arrayBuffer())
      if (body.length > MAX_PHOTO_BYTES) return res.status(404).end()
      res.setHeader('Content-Type', photo.contentType)
      res.setHeader('Cache-Control','public, max-age=120, s-maxage=300')
      return res.status(200).end(body)
    } catch { return res.status(404).end() }
  }
  if (action === 'notes') {
    if (!method(req, res, ['GET'])) return
    if (!active()) return res.status(200).json({ mode: 'example' })
    try {
      const snapshot = (await readPosts())?.value
      if (!snapshot || !Number.isFinite(Date.parse(snapshot.syncedAt)) || Date.now() - Date.parse(snapshot.syncedAt) > 36 * 3600000 || !Array.isArray(snapshot.posts)) {
        return res.status(200).json({ mode: 'pending' })
      }
      return res.status(200).json({ mode: 'live', syncedAt: snapshot.syncedAt, posts: snapshot.posts.slice(0, MAX_POSTS) })
    } catch {
      return res.status(200).json({ mode: 'pending' })
    }
  }
  // No private state or X requests from Preview or in an unconfigured deployment.
  if (!active()) {
    if (action === 'sync') {
      if (!method(req, res, ['GET'])) return
      return res.status(200).json({ state: 'disabled' })
    }
    return html(res, 503, '同步尚未启用。')
  }
  let stage = 'request'
  try {
    if (action === 'start') {
      if (!method(req, res, ['GET','POST'])) return
      if (!process.env.X_SETUP_CODE) return html(res, 503, '尚未配置站长授权。')
      if (req.method === 'GET') return form(res)
      if (req.headers.origin !== SITE) return html(res, 403, '授权来源无效，请重新打开授权页面后重试。')
      if (!equal(typeof req.body?.setup === 'string' ? req.body.setup.trim() : null, process.env.X_SETUP_CODE)) return html(res, 403, '授权密码错误，请核对设置码。')
      stage = 'storage-read'
      if (await readAuth()) return html(res, 409, '账号已经授权；如需重新授权，请先由站长停用并清理旧授权。')
      const state = random()
      const verifier = random()
      res.setHeader('Set-Cookie', COOKIE + '=' + seal({ state, verifier, at: Date.now() }, process.env.X_NOTES_KEY) + '; Max-Age=600; ' + COOKIE_OPTIONS)
      return res.redirect(303, authorizeUrl(process.env.X_CLIENT_ID, state, verifier))
    }
    if (action === 'callback') {
      if (!method(req, res, ['GET'])) return
      clear(res)
      let payload
      try {
        payload = open(req.cookies[COOKIE] || '', process.env.X_NOTES_KEY)
      } catch {
        return html(res, 400, '授权状态无效，请重新开始。')
      }
      if (Date.now() - payload.at > TEN_MINUTES || payload.at > Date.now() ||
        !equal(payload.state, req.query.state) || typeof req.query.code !== 'string') return html(res, 400, '授权状态无效，请重新开始。')
      stage = 'storage-read'
      if (await readAuth()) return html(res, 409, '账号已授权。')
      stage = 'token-exchange'
      const tokens = await exchange({ grant_type: 'authorization_code', code: req.query.code, code_verifier: payload.verifier })
      stage = 'account-check'
      const ownerId = await owner(tokens.accessToken)
      stage = 'storage-write'
      await saveAuth({ ...tokens, ownerId })
      // Perform the first bounded sync after the owner grants read-only access.
      let status = '下一次定时运行将同步公开原创推文。'
      try {
        const result = await sync()
        if (result.state === 'synced') status = '已完成首次同步，共 ' + result.count + ' 条公开原创推文。'
      } catch (err) {
        console.warn('[rixi-x] initial-sync', Number.isInteger(err?.status) ? err.status : 0)
        status = '首次同步未成功，后续将在定时运行时重试。'
      }
      return html(res, 200, '已完成 @' + HANDLE + ' 的只读授权。' + status + '<a href="/notes">返回只言片语</a>')
    }
    if (action === 'photo-backfill') {
      if (!method(req, res, ['POST'])) return
      if (process.env.X_MEDIA_ENABLED !== '1' || Date.now() >= Date.parse('2026-12-25T16:00:00Z') || !process.env.X_MEDIA_BACKFILL_SECRET ||
        !equal(req.headers.authorization, 'Bearer ' + process.env.X_MEDIA_BACKFILL_SECRET)) return res.status(401).end()
      stage = 'photo-backfill'
      const result = await sync({ backfill: true })
      return res.status(200).json(result)
    }
    if (action === 'sync') {
      if (!method(req, res, ['GET'])) return
      if (!process.env.CRON_SECRET || !equal(req.headers.authorization, 'Bearer ' + process.env.CRON_SECRET)) return res.status(401).end()
      stage = 'sync'
      const result = await sync()
      return res.status(200).json(result)
    }
    return res.status(404).end()
  } catch (err) {
    const status = Number.isInteger(err?.status) ? err.status : 0
    console.warn('[rixi-x] authorization diagnostic', stage, status)
    const reason = {
      'token-exchange': 'X 令牌交换失败，请检查应用 OAuth 2.0 配置。',
      'account-check': 'X 账号验证失败，请确认登录的是站长指定的公开账号。',
      'storage-read': '私有存储读取失败。',
      'storage-write': '私有存储保存失败。',
      'sync': '同步暂时失败。'
    }[stage] || '暂时无法完成该操作。'
    return html(res, 502, reason + '（诊断：' + stage + (status ? ' / HTTP ' + status : '') + '）')
  }
}
