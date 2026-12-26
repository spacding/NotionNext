// Personal standalone pages should have a centered layout without a sidebar.
export function isSingleColumnPage(post, asPath) {
  if (post?.type === 'Post') return false
  const path = (asPath || '').split(/[?#]/)[0]
  return ['friends', 'about'].includes(post?.slug) ||
    /^\/(friends|about)\/?$/.test(path) ||
    ['友情链接', '关于博主'].includes(post?.title)
}
