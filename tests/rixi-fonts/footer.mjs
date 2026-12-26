import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const source = fs.readFileSync(new URL('../../themes/xuhome/components/Footer.js', import.meta.url), 'utf8')
test('phone footer is two centered lines with attribution, desktop keeps full information', () => {
  assert.match(source, /px-14 md:px-6[^']*flex-col md:flex-row[^']*text-center md:text-left/)
  assert.match(source, /className='md:hidden[^']*'>\s*Powered by <a[^>]*>NotionNext<\/a>/)
  assert.match(source, /className='hidden md:flex[^']*'>\s*<PoweredBy \/>/)
  assert.match(source, /XuHome Theme/)
  assert.match(source, /<AnalyticsBusuanzi \/>/)
  assert.match(source, /text-sm font-black/)
})

test('copyright preserves Sunmrc casing and continues to update the year', () => {
  assert.match(source, /\? 'Sunmrc' : configuredAuthor/)
  assert.match(source, /new Date\(\).getFullYear\(\)/)
  assert.match(source, /\{author\}/)
  assert.doesNotMatch(source, /uppercase tracking-wider/)
})
