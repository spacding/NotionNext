import { normalizePosts } from './x-core.mjs'
import { snapshotDiagnostic } from './snapshot-store.mjs'
import { syncWeek } from './sync-policy.mjs'
import { noteDisplayParts } from './note-display.mjs'

// Owner approved exactly one additional link refresh on Dec 26, 2026.
// Both the route and sync runner enforce expiry; the normal weekly lease is separate.
const LINK_REFRESH_START = Date.parse('2026-12-26T15:22:00Z')
const LINK_REFRESH_END = Date.parse('2026-12-26T17:00:00Z')
export const linkRefreshAllowed = now => now >= LINK_REFRESH_START && now < LINK_REFRESH_END

// One normal attempt per UTC week (Monday through Sunday). The caller still enforces all authorization
// and budget constraints; injected dependencies allow deterministic offline tests.
export async function runSync(deps, { backfill = false, linkRefresh = false } = {}) {
  const { readAuth, saveAuth, exchange, owner, recent, readPosts, savePosts,
    mirrorPhotos, prunePhotos, now = Date.now, logger = console } = deps
  if (linkRefresh && (backfill || !linkRefreshAllowed(now()))) return { state: 'expired' }
  let step = 'read-auth'
  let saved
  try { saved = await readAuth() } catch (err) {
    logger.warn('[rixi-x] sync stage', step, Number.isInteger(err?.status) ? err.status : 0)
    throw err
  }
  if (!saved) return { state: 'not-authorized' }
  let state = saved.value
  let etag = saved.etag
  const started = now()
  if (linkRefresh && !linkRefreshAllowed(started)) return { state: 'expired' }
  if (linkRefresh && state.linkRefresh20261226Attempt) return { state: 'already-attempted' }
  if (backfill && state.mediaBackfillAttempt) return { state: 'already-attempted' }
  if (!backfill && !linkRefresh && state.lastAttempt && syncWeek(state.lastAttempt) === syncWeek(started)) return { state: 'already-attempted' }
  state = { ...state, ...(linkRefresh ? { linkRefresh20261226Attempt: started } : backfill ? { mediaBackfillAttempt: started } : { lastAttempt: started }) }
  step = 'lease'
  try { etag = (await saveAuth(state, etag)).etag } catch (err) {
    logger.warn('[rixi-x] sync stage', step, Number.isInteger(err?.status) ? err.status : 0)
    throw err
  }
  try {
    step = 'refresh'
    if (state.expiresAt < started + 120000) {
      const tokens = await exchange({ grant_type: 'refresh_token', refresh_token: state.refreshToken })
      state = { ...state, ...tokens }
      await saveAuth(state, etag)
    }
    step = 'owner'
    const verifiedOwner = await owner(state.accessToken, { includeProfile: true })
    const verifiedId = typeof verifiedOwner === 'string' ? verifiedOwner : verifiedOwner?.id
    if (verifiedId !== state.ownerId) throw new Error('Owner changed')
    const profile = typeof verifiedOwner === 'object' ? verifiedOwner?.profile : undefined
    step = 'timeline'
    const result = await recent(state.accessToken, state.ownerId)
    step = 'normalize'
    let posts = normalizePosts(result.data, state.ownerId)
    if (result.photos) {
      // Reusing existing photo metadata is optional. A read/decode error must
      // not prevent fetching verified attachments from the same timeline result.
      let previous = null
      try { previous = (await readPosts())?.value } catch (err) {
        logger.warn('[rixi-x] photo reuse', ...snapshotDiagnostic(err, 'snapshot-read'))
      }
      try { posts = await mirrorPhotos(posts, result.data, result.media, previous) } catch {
        logger.warn('[rixi-x] photo mirror unavailable')
      }
    }
    step = 'save-snapshot'
    await savePosts({ syncedAt: new Date(now()).toISOString(), posts, ...(profile ? { profile } : {}) })
    if (result.photos) {
      try { await prunePhotos(posts) } catch { logger.warn('[rixi-x] photo cleanup deferred') }
    }
    const outcome = { state: 'synced', count: posts.length, photoCount: posts.reduce((n,p) => n + (p.photos?.length || 0), 0) }
    // Log only field coverage, never individual engagement values or links.
    const coverage = ['likes', 'replies', 'bookmarks'].map(key => posts.filter(p => Number.isSafeInteger(p.metrics?.[key])).length)
    logger.info('[rixi-x] public metric coverage', ...coverage)
    // Aggregate counts only: original external links expanded, attachment links
    // suppressed and still-unresolved shortlinks. Never log URLs or text.
    let expanded = 0, attachments = 0, unresolved = 0
    const short = value => /^https?:\/\/t\.co\//i.test(value || '')
    for (const post of posts) {
      for (const link of post.links || []) {
        if (link.media) attachments++
        else if (short(link.url) && !short(link.href)) expanded++
      }
      unresolved += noteDisplayParts(post.text, post.links, post.id, post.date).filter(part => short(part.href)).length
    }
    logger.info('[rixi-x] public link coverage', expanded, attachments, unresolved)
    logger.info('[rixi-x] sync result synced', outcome.count, outcome.photoCount)
    return outcome
  } catch (err) {
    if (step === 'save-snapshot') {
      // Account visibility and timeline were already verified; a storage-only
      // failure must not erase the last still-fresh, previously valid snapshot.
      logger.warn('[rixi-x] sync stage', ...snapshotDiagnostic(err))
      throw err
    }
    logger.warn('[rixi-x] sync stage', step, Number.isInteger(err?.status) ? err.status : 0, err?.message === 'X returned partial results' ? 'partial-results' : 'failed')
    // Preserve the existing fail-closed policy for authentication, account
    // visibility or unverified timeline failures. A secondary storage error
    // must not replace the original diagnostic.
    if (!backfill || err?.message === 'Not the public owner account' || err?.message === 'Owner changed') {
      try { await savePosts({ syncedAt: null, posts: [] }) } catch (clearError) {
        logger.warn('[rixi-x] snapshot hide failed', ...snapshotDiagnostic(clearError))
      }
    }
    throw err
  }
}
