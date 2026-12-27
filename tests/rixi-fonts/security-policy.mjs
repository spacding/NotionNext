import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import policy from '../../lib/rixi-security.cjs'
test('image optimizer accepts exact HTTPS hosts and never arbitrary remote hosts or SVG',()=>{
  assert.ok(policy.remotePatterns.every(x=>x.protocol==='https'&&!x.hostname.includes('*')))
  assert.ok(policy.remotePatterns.some(x=>x.hostname==='www.notion.so'))
  assert.ok(policy.remotePatterns.some(x=>x.hostname==='images.unsplash.com'))
  const config=fs.readFileSync(new URL('../../next.config.js',import.meta.url),'utf8')
  assert.match(config,/dangerouslyAllowSVG: false/)
  assert.doesNotMatch(config,/hostname: '\*\*'/)
})
test('common headers avoid permissive cross-origin credentials and do not preload unrelated subdomains',()=>{
  const headers=Object.fromEntries(policy.commonHeaders.map(x=>[x.key,x.value]))
  assert.equal(headers['X-Content-Type-Options'],'nosniff')
  assert.equal(headers['X-Frame-Options'],'SAMEORIGIN')
  assert.equal(headers['Strict-Transport-Security'],'max-age=31536000')
  assert.match(headers['Content-Security-Policy'],/frame-ancestors 'self'/)
  assert.equal(headers['Access-Control-Allow-Origin'],undefined)
  assert.ok(!policy.publicReadHeaders.some(x=>x.key==='Access-Control-Allow-Credentials'))
  assert.ok(policy.publicReadHeaders.some(x=>x.key==='Access-Control-Allow-Methods'&&!/POST|PUT|DELETE|PATCH/.test(x.value)))
  const config=fs.readFileSync(new URL('../../next.config.js',import.meta.url),'utf8')
  assert.match(config,/source: '\/api\/rss', headers: publicReadHeaders/)
  assert.match(config,/source: '\/api\/x-auth\/notes', headers: publicReadHeaders/)
  assert.doesNotMatch(config,/source: '\/api\/x-auth\/sync', headers: publicReadHeaders/)
})
test('security patches are pinned in manifest; global axios resolution also patched',()=>{
  const pkg=JSON.parse(fs.readFileSync(new URL('../../package.json',import.meta.url)))
  assert.equal(pkg.dependencies.next,'15.5.31')
  assert.equal(pkg.dependencies['@next/bundle-analyzer'],'15.5.31')
  assert.equal(pkg.dependencies.axios,'1.21.0')
  assert.equal(pkg.resolutions.axios,'1.21.0')
  const vercel=JSON.parse(fs.readFileSync(new URL('../../vercel.json',import.meta.url)))
  assert.match(vercel.installCommand,/--frozen-lockfile/)
  const lock=fs.readFileSync(new URL('../../yarn.lock',import.meta.url),'utf8')
  assert.match(lock,/next@15\.5\.31:\n  version "15\.5\.31"/)
  assert.match(lock,/axios@1\.21\.0:\n  version "1\.21\.0"/)
})
