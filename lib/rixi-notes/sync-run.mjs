import { normalizePosts } from './x-core.mjs'
import { snapshotDiagnostic } from './snapshot-store.mjs'
import { syncWeek } from './sync-policy.mjs'

// One normal attempt per UTC week (Monday through Sunday). The caller still enforces all authorization
// and budget constraints; injected dependencies allow deterministic offline tests.
export async function runSync(deps, { backfill = false } = {}) {
  const { readAuth, saveAuth, exchange, owner, recent, readPosts, savePosts,
    mirrorPhotos, prunePhotos, now = Date.now, logger = console } = deps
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
  if (backfill && state.mediaBackfillAttempt) return { state: 'already-attempted' }
  if (!backfill && state.lastAttempt && syncWeek(state.lastAttempt) === syncWeek(started)) return { state: 'already-attempted' }
  state = { ...state, ...(backfill ? { mediaBackfillAttempt: started } : { lastAttempt: started }) }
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
    if (await owner(state.accessToken) !== state.ownerId) throw new Error('Owner changed')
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
    await savePosts({ syncedAt: new Date(now()).toISOString(), posts })
    if (result.photos) {
      try { await prunePhotos(posts) } catch { logger.warn('[rixi-x] photo cleanup deferred') }
    }
    const outcome = { state: 'synced', count: posts.length, photoCount: posts.reduce((n,p) => n + (p.photos?.length || 0), 0) }
    // Log only field coverage, never individual engagement values or links.
    const coverage = ['likes', 'replies', 'bookmarks'].map(key => posts.filter(p => Number.isSafeInteger(p.metrics?.[key])).length)
    logger.info('[rixi-x] public metric coverage', ...coverage)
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
