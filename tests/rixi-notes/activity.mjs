import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_POSTS, normalizePosts } from '../../lib/rixi-notes/x-core.mjs'
import { photoCandidates } from '../../lib/rixi-notes/photo-core.mjs'
import { matchesKind, referenceAction, publicActivityPosts } from '../../lib/rixi-notes/activity-display.mjs'

const owner = '123'
const p = { id: '10', author_id: owner, created_at: '2026-12-28T12:00:00Z', text: '我的正文' }
const reply = { ...p, id:'11', in_reply_to_user_id:'456', referenced_tweets:[{type:'replied_to',id:'100'}] }
const quote = { ...p, id:'12', note_tweet:{text:'我的引用评论'}, referenced_tweets:[{type:'quoted',id:'101'}] }
const repost = { ...p, id:'13', text:'RT @someone: third-party text', referenced_tweets:[{type:'retweeted',id:'102'}],
  public_metrics:{like_count:999}, attachments:{media_keys:['3_123']}, entities:{urls:[{url:'https://secret.example'}]} }
const opts = { includeActivity:true }

test('activity is explicit opt-in; current original-only behavior unchanged', () => {
  assert.deepEqual(normalizePosts([p,reply,quote,repost],owner).map(x=>x.id),['10'])
})
test('own replies and quotes retain own text; references are link-only', () => {
  const rows = normalizePosts([p,reply,quote,repost],owner,opts)
  assert.equal(rows.length,4)
  const byId=id=>rows.find(x=>x.id===id)
  assert.equal(byId('11').kind,'reply')
  assert.equal(byId('11').text,p.text)
  assert.equal(byId('11').sourceUrl,'https://x.com/sunmrcln0l/status/11')
  assert.ok(!('referenceUrl' in byId('11'))) // avoid exposing a potentially protected reply target
  assert.equal(byId('12').kind,'quote')
  assert.equal(byId('12').text,'我的引用评论')
  assert.equal(byId('12').referenceUrl,'https://x.com/i/web/status/101')
  assert.deepEqual(byId('13'),{id:'13',date:'2026-12-28',createdAt:p.created_at,kind:'repost',text:'',sourceUrl:'https://x.com/i/web/status/102',referenceUrl:'https://x.com/i/web/status/102'})
})
test('no third-party rows, invalid reference or unexpected type allowed; duplicate IDs rejected', () => {
  const invalid=[{...p,author_id:'456'},{...reply,id:'14',referenced_tweets:[{type:'replied_to',id:'invalid'}]},
    {...quote,id:'15',referenced_tweets:[{type:'unknown',id:'1'}]}, {...repost,id:'16',referenced_tweets:[{type:'retweeted',id:'9'},{type:'quoted',id:'8'}]},
    {...p,id:'17',in_reply_to_user_id:'456'}, {...p,id:'18',referenced_tweets:{type:'quoted',id:'1'}}, null]
  assert.deepEqual(normalizePosts([...invalid,reply,reply],owner,opts).map(x=>x.id),['11'])
})
test('mixed timeline retains at most existing MAX_POSTS; no reference pagination',()=>{
  const rows=Array.from({length:MAX_POSTS+6},(_,i)=>({...reply,id:String(1000+i),created_at:new Date(Date.UTC(2026,11,28,0,i)).toISOString()}))
  assert.equal(normalizePosts(rows,owner,opts).length,MAX_POSTS)
})
test('repost media is never mirrored, including cached photo metadata',()=>{
  const [row]=normalizePosts([repost],owner,opts)
  const [result]=photoCandidates([row],[repost],[{type:'photo',media_key:'3_123',url:'https://pbs.twimg.com/media/sample.jpg'}])
  assert.deepEqual(result.photos,[])
})
test('filters are backward compatible; 转帖 includes quotes; reference links narrowly validated',()=>{
  const rows=normalizePosts([p,reply,quote,repost],owner,opts)
  assert.equal(rows.filter(x=>matchesKind(x,'all')).length,4)
  assert.equal(rows.filter(x=>matchesKind(x,'original')).length,1)
  assert.equal(rows.filter(x=>matchesKind(x,'reply')).length,1)
  assert.equal(rows.filter(x=>matchesKind(x,'repost')).length,2)
  assert.equal(referenceAction({kind:'quote',referenceUrl:'https://evil.example/status/1'}).href,null)
  assert.equal(referenceAction({kind:'reply',sourceUrl:'https://x.com/other/status/1'}).href,null)
  assert.equal(publicActivityPosts(rows,false).length,1)
  assert.equal(publicActivityPosts(rows,true).length,4)
})
