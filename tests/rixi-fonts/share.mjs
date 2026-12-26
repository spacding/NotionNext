import test from 'node:test'
import assert from 'node:assert/strict'
import { copyPageLink, sharePage } from '../../themes/xuhome/share-policy.mjs'

const data = { title: '友情链接', url: 'https://blog.sunmrc.com/friends' }
test('native sharing opens system share with exact title and URL', async () => {
  let shared
  const browser = { share: async value => { shared = value }, clipboard: { writeText: async () => assert.fail('should not copy') } }
  assert.equal(await sharePage(browser, data), 'shared')
  assert.deepEqual(shared, data)
})
test('user cancellation does not copy or open another platform', async () => {
  const browser = { share: async () => { throw { name: 'AbortError' } }, clipboard: { writeText: async () => assert.fail('should not copy') } }
  assert.equal(await sharePage(browser, data), 'cancelled')
})
test('unsupported or failed native sharing copies current link', async () => {
  let copied
  const clipboard = { writeText: async value => { copied = value } }
  assert.equal(await sharePage({clipboard}, data), 'copied')
  assert.equal(copied, data.url)
  assert.equal(await sharePage({ clipboard, share: async () => { throw Error('not available') } }, data), 'copied')
  assert.equal(await copyPageLink({clipboard}, data.url), 'copied')
})
test('clipboard unavailable or denied presents manual link instead', async () => {
  assert.equal(await sharePage({}, data), 'manual')
  assert.equal(await copyPageLink({clipboard:{writeText:async()=>{throw Error('denied')}}}, data.url), 'manual')
})
