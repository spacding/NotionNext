import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { authorizeUrl, equal, HANDLE, normalizePosts, open, random, seal } from '../../lib/rixi-notes/x-core.mjs'

test('authenticated encryption rejects tampering and wrong keys', () => {
  const secret = randomBytes(32).toString('hex')
  const data = { state: random(), verifier: random(), at: 123 }
  const encrypted = seal(data, secret)
  assert.deepEqual(open(encrypted, secret), data)
  assert.throws(() => open(encrypted, randomBytes(32).toString('hex')))
  const parts = encrypted.split('.')
  parts[1] = Buffer.alloc(16).toString('base64url')
  assert.throws(() => open(parts.join('.'), secret))
})
test('OAuth request is read-only, random state, S256 and exact callback', () => {
  const state = random()
  const verifier = random()
  const url = new URL(authorizeUrl('client', state, verifier))
  assert.equal(url.origin, 'https://x.com')
  assert.equal(url.searchParams.get('state'), state)
  assert.equal(url.searchParams.get('scope'), 'tweet.read users.read offline.access')
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.notEqual(url.searchParams.get('code_challenge'), verifier)
  assert.equal(url.searchParams.get('redirect_uri'), 'https://blog.sunmrc.com/api/x-auth/callback')
  assert.equal(equal(state, state), true)
  assert.equal(equal(state, random()), false)
  assert.equal(equal(state, [state]), false)
})
test('only original own posts, newest first, stable URLs and complete long text', () => {
  const p = { id: '10', author_id: '123', created_at: '2026-12-20T12:00:00Z', text: 'short' }
  const rows = normalizePosts([p, { ...p, id: '11', note_tweet: { text: 'long original' }, created_at: '2026-12-21T12:00:00Z' },
    { ...p, id: '20', author_id: '555' }, { ...p, id: '21', referenced_tweets: [{ type: 'retweeted' }] },
    { ...p, id: '22', referenced_tweets: [{ type: 'quoted' }] },
    { ...p, id: '23', in_reply_to_user_id: '555' }, { ...p, id: 'abc' }, p], '123')
  assert.deepEqual(rows.map(r => r.id), ['11','10'])
  assert.equal(rows[0].text, 'long original')
  assert.equal(rows[0].sourceUrl, 'https://x.com/' + HANDLE + '/status/11')
})
