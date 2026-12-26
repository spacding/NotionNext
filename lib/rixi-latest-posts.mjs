// The site's latest-published widget is distinct from recently edited posts.
export function isRixiCatalog(pageId) {
  return String(pageId || '').replace(/-/g, '') === '086436506a06825e93fb012f7507b1e0'
}

function timestamp(value) {
  if (value === undefined || value === null || value === '') return null
  const time = typeof value === 'number' ? value : new Date(value).getTime()
  return Number.isFinite(time) ? time : null
}

export function publicationTime(post) {
  return timestamp(post?.publishDate) ??
    timestamp(post?.date?.start_date) ??
    timestamp(post?.createdTime) ?? -Infinity
}

export function selectLatestPublishedPosts(pages, count = 6) {
  const numeric = Number(count)
  const limit = Number.isFinite(numeric) && numeric >= 0 ? Math.floor(numeric) : 6
  return (Array.isArray(pages) ? pages : [])
    .filter(post => post?.slug && post.type === 'Post' && post.status === 'Published')
    .map(post => ({ post, time: publicationTime(post) }))
    .sort((a, b) => b.time === a.time ? 0 : b.time - a.time)
    .slice(0, limit)
    .map(entry => entry.post)
}
