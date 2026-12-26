// Match the dedicated friend-links page only, not articles or other standalone pages.
export function isFriendsPage(slug, asPath) {
  return slug === 'friends' || /^\/friends\/?$/.test((asPath || '').split(/[?#]/)[0])
}
