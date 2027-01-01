// Separate, testable history engine. No live HTTP or storage I/O in this module.
// Archive data must NOT be published without verified content-compliance coverage.
import { normalizePosts } from './x-core.mjs'

export const TIMELINE_LIMIT = 3200
export const ARCHIVE_LIMIT = 3200
export const MAX_VERIFICATION_AGE = 24 * 60 * 60 * 1000
// Conservative upper bound for the known price table, in thousandths of USD:
// general Post read ($0.005) + up to four media objects ($0.020).
// The account's existing billing limit remains authoritative; never change it.
export const POST_MILLS = 5
export const MEDIA_MILLS = 5
export const OWNER_MILLS = 10
const MAX_PAGE = 25
const ID = /^[1-9][0-9]{0,23}$/
export function isId(id) { return typeof id === 'string' && ID.test(id) }
export function compareId(a, b) {
  if (!isId(a) || !isId(b)) throw new Error('Invalid post identifier')
  return a.length - b.length || (a === b ? 0 : a > b ? 1 : -1)
}
export function pageSize(remainingMills, media = true) {
  if (!Number.isSafeInteger(remainingMills) || remainingMills < 0) throw new Error('Invalid budget')
  const n = Math.min(MAX_PAGE, Math.floor(remainingMills / (POST_MILLS + (media ? 4 * MEDIA_MILLS : 0))))
  return n >= 5 ? n : 0
}
function maxId(a, b) { return !a ? b : !b ? a : compareId(a,b) >= 0 ? a : b }
function minId(a, b) { return !a ? b : !b ? a : compareId(a,b) <= 0 ? a : b }
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
const validDate = (value, now) => timestamp(value) && Date.parse(value) <= now
const newest = (a,b) => compareId(b.id,a.id)
// Reject explicitly restricted or community-scoped material. Never retain raw
// referenced posts, other authors' media, private fields or API responses.
function publicCandidate(post) {
  return !post.withheld && !post.community_id && (post.scopes == null || (typeof post.scopes === 'object' && !Array.isArray(post.scopes) && Object.keys(post.scopes).length === 0) || (Array.isArray(post.scopes) && post.scopes.length === 0))
}
function validPost(p) {
  return p && isId(p.id) && timestamp(p.createdAt) && typeof p.text === 'string'
}

export function emptyArchive() {
  return { version: 1, bootstrapped: false, highWater: null, pending: null, posts: [], rehydrateIds: [], syncedAt: null }
}

// Each step works against a fixed lower bound and resumes strictly below the
// oldest fetched ID. The highest raw ID is separate from normalized/displayed IDs.
export function planArchive(previous = emptyArchive()) {
  if (previous.version !== 1 || !Array.isArray(previous.posts) ||
      previous.posts.length > ARCHIVE_LIMIT ||
      previous.highWater != null && !isId(previous.highWater)) throw new Error('Invalid archive')
  if (!previous.bootstrapped && previous.highWater !== null) throw new Error('Invalid bootstrap checkpoint')
  const pending = previous.pending
  if (pending) {
    if (!isId(pending.before) || !isId(pending.highest) ||
        compareId(pending.before,pending.highest) > 0 ||
        !Array.isArray(pending.posts) || pending.posts.length > ARCHIVE_LIMIT ||
        !Array.isArray(pending.observedIds) || pending.observedIds.length > TIMELINE_LIMIT ||
        pending.observedIds.some(id => !isId(id)) ||
        !pending.observedIds.includes(pending.before) ||
        !pending.observedIds.includes(pending.highest) ||
        pending.since !== previous.highWater ||
        pending.since && compareId(pending.since,pending.before) >= 0) throw new Error('Invalid pending checkpoint')
    return { sinceId: pending.since, untilId: pending.before, mode: previous.bootstrapped ? 'incremental' : 'bootstrap' }
  }
  return { sinceId: previous.highWater, untilId: null, mode: previous.bootstrapped ? 'incremental' : 'bootstrap' }
}

// xFetchPage is injected and must validate the owner before invoking this method.
// It returns only the documented own-timeline page, never an external timeline.
// No retries after budget, rate limit, partial result or authorization errors.
export async function collectArchivePages({ ownerId, plan, fetchPage, budgetMills, includeMedia = true,
    includeActivity = true, maxPages = 8, maxRaw = TIMELINE_LIMIT, now = Date.now }) {
  if (!isId(ownerId) || !Number.isSafeInteger(budgetMills) || budgetMills < 0 || budgetMills > 2000 ||
      !Number.isSafeInteger(maxRaw) || maxRaw < 0 || maxRaw > TIMELINE_LIMIT ||
      !Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > 32 ||
      plan.sinceId != null && !isId(plan.sinceId) || plan.untilId != null && !isId(plan.untilId)) throw new Error('Invalid collection plan')
  const rawById = new Map(), mediaByKey = new Map(), observed = new Set(), tokens = new Set()
  let highest = null, oldest = null, token = null, pages = 0, spentMills = 0, complete = false
  const started = now()
  while (pages < maxPages && now() - started < 90000 && observed.size < maxRaw) {
    const preferred = pageSize(budgetMills-spentMills,includeMedia)
    if (!preferred) break
    // X has a 5-item minimum. Never request more than the remaining raw cap.
    const count = Math.min(preferred,maxRaw-observed.size)
    if (count < 5) break
    const result = await fetchPage({ maxResults: count, sinceId: plan.sinceId, untilId: plan.untilId, paginationToken: token, includeMedia, includeActivity })
    pages++
    const data = result?.data, media = result?.media ?? [], meta = result?.meta
    if (!Array.isArray(data) || !Array.isArray(media) || data.length > count ||
        !meta || meta.result_count !== data.length || media.length > data.length * 4 ||
        result.partial === true) throw new Error('Unverified timeline page')
    spentMills += data.length * POST_MILLS + media.length * MEDIA_MILLS
    // Bounds are exclusive, as documented by the X user-timeline endpoint.
    for (const post of data) {
      if (!post || post.author_id !== ownerId || !isId(post.id) ||
          plan.sinceId && compareId(post.id, plan.sinceId) <= 0 ||
          plan.untilId && compareId(post.id, plan.untilId) >= 0 ||
          observed.has(post.id)) throw new Error('Unexpected timeline identifier')
      observed.add(post.id)
      highest = maxId(highest,post.id)
      oldest = minId(oldest,post.id)
      if (publicCandidate(post)) rawById.set(post.id,post)
    }
    for (const m of media) if (m && typeof m.media_key === 'string') mediaByKey.set(m.media_key,m)
    const next = meta.next_token
    if (next == null) { complete = true; break }
    if (!data.length || typeof next !== 'string' || !next || next.length > 4096 || tokens.has(next))
      throw new Error('Invalid continuation')
    tokens.add(next)
    token = next
  }
  const raw = [...rawById.values()]
  const posts = normalizePosts(raw,ownerId,{ includeActivity,limit:ARCHIVE_LIMIT })
  // The raw response is intentionally available only in memory for the existing
  // photo mirror function. Persist only normalized posts after it runs.
  return { complete, highest, oldest, observedIds:[...observed], pages, spentMills,
    posts, raw, media:[...mediaByKey.values()], verifiedAt:new Date(now()).toISOString() }
}

function mergePosts(previous, incoming, observedIds) {
  // The observed set includes rejected/withheld posts; a missing normalized
  // value must remove an older copy rather than resurrect its text.
  const map = new Map(previous.filter(validPost).map(p=>[p.id,p]))
  for (const id of observedIds) map.delete(id)
  for (const p of incoming) {
    if (!validPost(p) || !observedIds.includes(p.id)) throw new Error('Unverified normalized post')
    map.set(p.id,p)
  }
  if (map.size > ARCHIVE_LIMIT) throw new Error('Archive capacity reached')
  return [...map.values()].sort(newest)
}

// Do not advance highWater until every page in the fixed range is accounted for.
// An incomplete first scan never overwrites the existing live rolling feed.
export function commitArchiveStep(previous, result, mirroredPosts = result.posts, now = Date.now()) {
  const plan = planArchive(previous)
  if (!validDate(result.verifiedAt,now) || !Array.isArray(result.observedIds) ||
      result.observedIds.some(id=>!isId(id)) || new Set(result.observedIds).size!==result.observedIds.length ||
      result.observedIds.some(id=>plan.sinceId && compareId(id,plan.sinceId)<=0 ||
        plan.untilId && compareId(id,plan.untilId)>=0)) throw new Error('Invalid step')
  const prior = previous.pending
  const observedIds = [...new Set([...(prior?.observedIds || []),...result.observedIds])]
  const highest = observedIds.reduce(maxId,null)
  const before = observedIds.reduce(minId,null)
  if (observedIds.length > TIMELINE_LIMIT || result.highest !== result.observedIds.reduce(maxId,null) ||
      result.oldest !== result.observedIds.reduce(minId,null)) throw new Error('Invalid page bounds')
  const incoming = mirroredPosts.map(p=>({...p,verifiedAt:result.verifiedAt}))
  const staged = mergePosts(prior?.posts || [],incoming,result.observedIds)
  if (!result.complete) {
    if (!before) return previous // e.g. no budget before the first request
    return { ...previous, pending:{since:plan.sinceId,before,highest,posts:staged,observedIds} }
  }
  const base = previous.bootstrapped ? previous.posts : []
  return { ...previous, version:1,bootstrapped:true,highWater:maxId(previous.highWater,highest),
    pending:null,posts:mergePosts(base,staged,observedIds),rehydrateIds:(previous.rehydrateIds||[]).filter(id=>!staged.some(p=>p.id===id)),syncedAt:new Date(now).toISOString() }
}

// A completed compliance job may concern exactly the IDs it was submitted with.
// It must never renew timestamps for posts added concurrently or for a failed
// or incomplete job. 'rehydrate' content is hidden until independently refreshed.
export function applyArchiveCompliance(archive, { ids, actions, checkedAt, completed }, now = Date.now()) {
  if (completed !== true || !validDate(checkedAt,now) || !Array.isArray(ids) ||
      ids.some(id=>!isId(id)) || new Set(ids).size!==ids.length || !Array.isArray(actions))
    throw new Error('Incomplete compliance proof')
  const checked=new Set(ids), remove=new Set(), deleted=new Set(), rehydrate=new Set(archive.rehydrateIds||[])
  for (const a of actions) {
    if (!checked.has(a?.id) || !['delete','rehydrate','scrub_geo'].includes(a.action))
      throw new Error('Unknown compliance result')
    if (a.action !== 'scrub_geo') remove.add(a.id)
    if (a.action === 'delete') deleted.add(a.id)
    if (a.action === 'rehydrate') rehydrate.add(a.id)
  }
  const update = posts => posts.filter(p=>!remove.has(p.id)).map(p=>
    checked.has(p.id) && Date.parse(checkedAt)>=Date.parse(p.verifiedAt||'1970-01-01') ? {...p,verifiedAt:checkedAt} : p)
  return {...archive,posts:update(archive.posts),rehydrateIds:[...rehydrate].filter(id=>!deleted.has(id)),
    ...(archive.pending ? {pending:{...archive.pending,posts:update(archive.pending.posts)}} : {})}
}

// For a history mirror, a renewed sync-wide timestamp is NOT proof for old posts.
// Owner visibility and a per-item proof must both be current. No X call on reads.
export function visibleArchivePosts(archive, ownerVerifiedAt, now = Date.now()) {
  if (!archive?.bootstrapped || !Array.isArray(archive.posts) ||
      !validDate(ownerVerifiedAt,now) || now-Date.parse(ownerVerifiedAt)>=MAX_VERIFICATION_AGE) return []
  return archive.posts.filter(p=>validPost(p) && validDate(p.verifiedAt,now) && now-Date.parse(p.verifiedAt)<MAX_VERIFICATION_AGE)
    .map(({verifiedAt,...p})=>p)
}
