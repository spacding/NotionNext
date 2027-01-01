import {visibleArchivePosts,MAX_VERIFICATION_AGE} from './archive-core.mjs'
import {freshSnapshot} from './sync-policy.mjs'
import {publicActivityPosts} from './activity-display.mjs'
// Never resurrect the previous rolling feed after an archive has become live.
export function selectVisibleSnapshot(archive,rolling,includeActivity,now=Date.now()){
  if(archive?.bootstrapped===true){
    const ownerDate=Date.parse(archive.ownerVerifiedAt)
    if(!Number.isFinite(ownerDate)||ownerDate>now||now-ownerDate>=MAX_VERIFICATION_AGE)return null
    const posts=publicActivityPosts(visibleArchivePosts(archive,archive.ownerVerifiedAt,now),includeActivity)
    if(archive.posts.length && !posts.length && !visibleArchivePosts(archive,archive.ownerVerifiedAt,now).length)return null
    return {archive:true,posts,syncedAt:archive.syncedAt,profile:archive.profile}
  }
  if(!freshSnapshot(rolling,now))return null
  return {...rolling,posts:publicActivityPosts(rolling.posts,includeActivity),archive:false}
}
