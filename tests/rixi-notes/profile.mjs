import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { avatarSource, mirrorAvatar, snapshotAvatar, publicProfile, MAX_AVATAR_BYTES } from '../../lib/rixi-notes/profile.mjs'
import { runSync } from '../../lib/rixi-notes/sync-run.mjs'
const url='https://pbs.twimg.com/profile_images/12345/abc_normal.jpg'
const img=Buffer.alloc(32);img[0]=255;img[1]=216;img[2]=255
test('avatar URL is restricted to X profile image CDN; redirects, arbitrary paths and query are rejected or stripped',()=>{
  assert.equal(avatarSource(url+'?secret=anything#tag'),url)
  for(const value of ['http://pbs.twimg.com/profile_images/123/abc.jpg','https://pbs.twimg.com.evil.test/profile_images/123/abc.jpg','https://pbs.twimg.com/media/abc.jpg','https://abc:xyz@pbs.twimg.com/profile_images/123/abc.jpg','https://pbs.twimg.com/profile_images/123/abc.svg'])assert.equal(avatarSource(value),null)
})
test('verified avatar is mirrored, same-origin profile output exposes no copied base64 or extra private fields',async()=>{
  let calls=0
  const avatar=await mirrorAvatar(url,async (source,opts)=>{calls++;assert.equal(source,url);assert.equal(opts.redirect,'error');return new Response(img)})
  assert.equal(calls,1)
  const profile={name:' Sunmrc ',avatar,accessToken:'never'}
  assert.deepEqual(publicProfile(profile),{name:'Sunmrc',hasAvatar:true})
  assert.deepEqual(snapshotAvatar(profile).bytes,img)
  assert.equal(publicProfile(undefined),undefined)
})
test('invalid image, oversized image, unavailable CDN and missing profile fall back safely',async()=>{
  assert.equal(await mirrorAvatar(url,async()=>new Response('<svg></svg>')),null)
  assert.equal(await mirrorAvatar(url,async()=>new Response(Buffer.alloc(MAX_AVATAR_BYTES+1))),null)
  assert.equal(await mirrorAvatar(url,async()=>{throw Error('offline')}),null)
  assert.equal(snapshotAvatar({avatar:{type:'image/svg+xml',base64:img.toString('base64')}}),null)
  assert.deepEqual(publicProfile({name:'Sunmrc'}),{name:'Sunmrc',hasAvatar:false})
})
test('same bounded owner and timeline read stores profile atomically with posts',async()=>{
  const now=Date.parse('2027-01-01T01:00:00Z');let ownerCalls=0,timelineCalls=0,snapshot
  const profile={name:'Sunmrc',avatar:{type:'image/jpeg',base64:img.toString('base64')}}
  const result=await runSync({readAuth:async()=>({etag:'lease',value:{ownerId:'42',accessToken:'fixture',expiresAt:now+86400000}}),saveAuth:async()=>({etag:'leased'}),owner:async(token,options)=>{ownerCalls++;assert.equal(options.includeProfile,true);return {id:'42',profile}},recent:async()=>{timelineCalls++;return {data:[{id:'123',author_id:'42',created_at:'2026-12-26T00:00:00Z',text:'test'}],photos:false}},savePosts:async value=>{snapshot=value},now:()=>now,logger:{warn(){},info(){}}})
  assert.equal(result.state,'synced');assert.equal(ownerCalls,1);assert.equal(timelineCalls,1);assert.deepEqual(snapshot.profile,profile);assert.equal(snapshot.posts.length,1)
})
test('new UI has linked author, matching icon boxes, and all actual action links open same original post',()=>{
  const page=fs.readFileSync(new URL('../../pages/notes/index.js',import.meta.url),'utf8')
  assert.match(page,/function NoteAuthor/)
  assert.match(page,/href=\{PROFILE_URL\}/)
  assert.match(page,/h-6 w-6 shrink-0 rounded-full/)
  assert.match(page,/h-4 w-4 shrink-0/)
  assert.equal((page.match(/href=\{note.sourceUrl\}/g)||[]).length,2)
  assert.match(page,/NoteActions note=\{note\}/)
  assert.match(page,/feed.profile\?\.hasAvatar/)
  const route=fs.readFileSync(new URL('../../pages/api/x-auth/[action].js',import.meta.url),'utf8')
  const block=route.slice(route.indexOf("if (action === 'avatar')"),route.indexOf("if (action === 'photo')"))
  assert.match(block,/!active\(\)/);assert.match(block,/freshSnapshot\(snapshot\)/);assert.match(block,/snapshotAvatar\(snapshot.profile\)/)
  const server=fs.readFileSync(new URL('../../lib/rixi-notes/x-server.js',import.meta.url),'utf8')
  assert.match(server,/xFetch\('users\/me', token, \{ 'user.fields': includeProfile \? 'protected,profile_image_url' : 'protected' \}\)/)
})
