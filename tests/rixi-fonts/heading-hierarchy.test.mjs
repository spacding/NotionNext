import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const style = readFileSync(new URL('../../themes/xuhome/style.js', import.meta.url), 'utf8')
const sidebar = readFileSync(new URL('../../themes/xuhome/components/SideBar.js', import.meta.url), 'utf8')

test('Notion heading styles follow block level, not the shifted HTML tag', () => {
  const sizes = [1, 2, 3, 4].map(level => {
    const rule = style.match(new RegExp('#theme-xuhome #notion-article \\.notion-h' + level + ' \\{([^}]+)\\}'))
    assert.ok(rule, 'Missing Notion heading level ' + level)
    return parseFloat(rule[1].match(/font-size:\s*([\d.]+)rem/)[1])
  })
  assert.deepEqual(sizes, [1.75, 1.5, 1.25, 1.125])
  assert.ok(sizes.every((size, i) => i === 0 || size < sizes[i - 1]))
  assert.doesNotMatch(style, /#theme-xuhome #notion-article h[1-5]\s*\{/)
})

test('Heading title uses the heading line height for wrapped Chinese text', () => {
  assert.match(style, /#theme-xuhome #notion-article \.notion-h-title \{\s*line-height: inherit;/)
})

test('Article TOC differentiates top-level entries while preserving indentation and anchors', () => {
  assert.match(sidebar, /\(item\.indentLevel \|\| 0\) === 0 \? 'text-\[15px\] font-bold' : 'text-sm font-medium'/)
  assert.ok(sidebar.includes('paddingLeft: `\${(item.indentLevel || 0) * 12 + 4}px`'))
  assert.ok(sidebar.includes('href={`#\${uuidToId(item.id)}`}'))
})
