import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const source = fs.readFileSync(new URL('../../themes/xuhome/components/Uptime.js', import.meta.url), 'utf8')
test('uptime title and time units are Chinese while retaining configurable title and original calculation', () => {
  assert.match(source, /\? '已运行' : configuredTitle/)
  for (const unit of ['天', '时', '分', '秒']) assert.ok(source.includes("label: '" + unit + "'"))
  assert.match(source, /calcElapsed\(since\)/)
  assert.match(source, /setInterval/)
  assert.match(source, /font-black text-sm/)
})
