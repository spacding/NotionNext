import test from 'node:test'
import assert from 'node:assert/strict'
import { noteDisplayText } from '../../lib/rixi-notes/note-display.mjs'

test('hide X attachment shortlink from text without changing original data', () => {
  const post = {text:'体验不错，已支持 @HiTw93\nhttps://t.co/fixture', sourceUrl:'https://x.com/example/status/123', photos:[{key:'3_1'}]}
  assert.equal(noteDisplayText(post.text),'体验不错，已支持 @HiTw93')
  assert.ok(post.text.endsWith('https://t.co/fixture'))
  assert.equal(post.sourceUrl,'https://x.com/example/status/123')
  assert.equal(post.photos.length,1)
})
test('hide external and short URLs, preserve Chinese text/punctuation and line breaks', () => {
  assert.equal(noteDisplayText('新工具 https://example.com/a?x=1\n第二行 https://t.co/a。'), '新工具\n第二行。')
  assert.equal(noteDisplayText('链接：https://example.com/a欢迎试试'), '链接：欢迎试试')
  assert.equal(noteDisplayText('www.example.com'), '')
})
test('preserve all ordinary text and formatting when no links occur', () => {
  assert.equal(noteDisplayText('日有升落\n\n潮有往复。'), '日有升落\n\n潮有往复。')
  assert.equal(noteDisplayText('  @Sunmrc #生活  '), '  @Sunmrc #生活  ')
  assert.equal(noteDisplayText(null),'')
})
