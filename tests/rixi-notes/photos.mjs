import test from 'node:test'
import assert from 'node:assert/strict'
import { photoPath, photoSource, photoCandidates, safePhotoType, visiblePhoto, MAX_PHOTO_BYTES } from '../../lib/rixi-notes/photo-core.mjs'

test('only valid X photo CDN locations, no redirect or arbitrary path', () => {
  assert.equal(photoPath('3_123'), 'rixi/x-photos-v1/3_123')
  for (const key of ['../x-auth-v1.json','7_123','3_xyz','3_1/2', ['3_12']]) assert.equal(photoPath(key), null)
  assert.equal(photoSource('https://pbs.twimg.com/media/abcd.jpg'), 'https://pbs.twimg.com/media/abcd?format=jpg&name=medium')
  for (const url of ['https://evil.example/media/a.jpg','https://pbs.twimg.com.evil.example/media/a.jpg','https://pbs.twimg.com:123/media/a.jpg','https://pbs.twimg.com@evil.example/media/a.jpg','http://pbs.twimg.com/media/a.jpg','https://pbs.twimg.com/profile_images/a.jpg']) assert.equal(photoSource(url), null)
})
test('match only attached photos of already-approved posts; skip videos, foreign and duplicates', () => {
  const posts = [{id:'1',text:'owner'}]
  const rows = [{id:'1',attachments:{media_keys:['3_1','3_1','7_2','3_2']}},{id:'2',attachments:{media_keys:['3_3']}}]
  const media = [{media_key:'3_1',type:'photo',url:'https://pbs.twimg.com/media/one.jpg',alt_text:'hello',width:680,height:500},{media_key:'7_2',type:'video',preview_image_url:'https://pbs.twimg.com/media/video.jpg'},{media_key:'3_2',type:'photo',url:'https://evil.example/a.jpg'},{media_key:'3_3',type:'photo',url:'https://pbs.twimg.com/media/foreign.jpg'}]
  assert.equal(photoCandidates(posts,rows,media)[0].photos.length,1)
  assert.equal(photoCandidates(posts,rows,media)[0].photos[0].alt,'hello')
})
test('only JPEG PNG WebP magic signatures and byte limits; no stale or unlisted public routes', () => {
  assert.equal(safePhotoType(Buffer.from([255,216,255,1,2,3,4,5,6,7,8,9])), 'image/jpeg')
  assert.equal(safePhotoType(Buffer.from('<svg>unsafe</svg>')),null)
  assert.equal(safePhotoType(Buffer.alloc(MAX_PHOTO_BYTES+1)),null)
  const now = Date.parse('2026-12-25T04:00:00Z')
  const snapshot = {syncedAt:new Date(now).toISOString(),posts:[{photos:[{key:'3_1',contentType:'image/jpeg'}]}]}
  assert.ok(visiblePhoto(snapshot,'3_1',now))
  assert.equal(visiblePhoto(snapshot,'3_2',now),null)
  assert.ok(visiblePhoto(snapshot,'3_1',now+7*86400000))
  assert.equal(visiblePhoto(snapshot,'3_1',now+8*86400000+1),null)
  assert.equal(visiblePhoto(snapshot,'3_1',now-1),null)
})
