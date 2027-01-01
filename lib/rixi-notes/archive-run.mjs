// Orchestration for a distinct private archive, never the normal rolling snapshot.
// A production caller must obtain a real budget allowance and a single-flight
// lease spanning both OAuth refresh and the complete read/write transaction.
// There is deliberately no public route or cron for this unfinished activation.
import { collectArchivePages, commitArchiveStep, emptyArchive, planArchive, OWNER_MILLS } from './archive-core.mjs'

export async function runArchiveStep({ readArchive, writeArchive, verifyOwner, fetchPage, mirrorPhotos, 
    budgetMills, expectedOwnerId, includeMedia=true, includeActivity=true, now=Date.now }) {
  if (!Number.isSafeInteger(budgetMills) || budgetMills < 135 || budgetMills > 2000)
    throw new Error('No verified budget allowance')
  // Fail before paid requests if storage cannot be read/validated.
  const saved=await readArchive()
  const previous=saved?.value || emptyArchive()
  const plan=planArchive(previous)
  if (saved && (typeof saved.etag!=='string' || !saved.etag)) throw new Error('Missing archive ETag')
  const owner=await verifyOwner()
  if (!owner || owner.id !== expectedOwnerId || owner.protected !== false) throw new Error('Not the verified public owner')
  const result=await collectArchivePages({ ownerId:owner.id,plan,fetchPage,
    budgetMills:budgetMills-OWNER_MILLS,includeMedia,includeActivity,now })
  if (!result.pages) return {state:'budget-limited',posts:previous.posts.length,pending:!!previous.pending}
  // Do not use a rolling-snapshot prune during staging; it would remove photos
  // belonging to another page or the existing live feed.
  const posts=includeMedia ? await mirrorPhotos(result.posts,result.raw,result.media,
    {posts:[...previous.posts,...(previous.pending?.posts||[])]}) : result.posts
  const next={...commitArchiveStep(previous,result,posts,now()),ownerVerifiedAt:result.verifiedAt,...(owner.profile?{profile:owner.profile}:{})}
  // CAS against the revision actually read; do not re-HEAD and overwrite if a
  // competing compliance update or other writer changed the state.
  await writeArchive(next,saved?.etag??null)
  return {state:result.complete?'complete':'continuation-required',posts:next.posts.length,
    staged:next.pending?.posts.length||0,pages:result.pages,photoCount:[...next.posts,...(next.pending?.posts||[])].reduce((n,p)=>n+(p.photos?.length||0),0),estimatedUpperMills:result.spentMills+OWNER_MILLS}
}
