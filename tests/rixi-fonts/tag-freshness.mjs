import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { refreshRixiArticleTags, alignRixiTagFields, rixiTagFingerprint } from '../../lib/rixi-tags.mjs'

const options = [{value:'工具',color:'pink'},{value:'思考',color:'yellow'},{value:'阅读',color:'purple'}]
const parent='abc123'
const row=(id,tags,status='Published',type='Post')=>({id,tags,status,type})
const block=(id,tags,overrides={})=>({id,type:'page',parent_id:parent,alive:true,
  properties:{title:[['test']],...(tags===undefined?{}:{tagProp:[[tags]]})},...overrides})
const decode = value => value[0][0]
const settings={tagKey:'tagProp',tagOptions:options,collectionId:parent,decode}

test('fresh per-page tags replace stale labels, retaining only current schema options', () => {
  const rows=[row('a',['工具','科研','软件','MATLAB','STK']),row('b',['工具']),row('c',['思考']),row('d',['工具'],'Draft'),row('e',['工具'],'Published','Page')]
  const fresh={a:block('a','工具,科研'),b:block('b',undefined),c:block('c','阅读,工具,阅读')}
  const result=refreshRixiArticleTags(rows,fresh,settings)
  assert.deepEqual(result,{direct:3,fallback:0,removed:1})
  assert.deepEqual(rows[0].tags,['工具'])
  assert.deepEqual(rows[0].tagItems,[{name:'工具',color:'pink'}])
  assert.deepEqual(rows[1].tags,[])
  assert.deepEqual(rows[2].tags,['阅读','工具'])
  assert.deepEqual(rows[3].tags,['工具'])
  assert.deepEqual(rows[4].tags,['工具'])
})

test('missing, partial or foreign page blocks cannot overwrite assignments; fallback still drops retired labels', () => {
  const rows=[row('a',['工具','软件']),row('b',['阅读']),row('c',['思考']),row('d',['阅读'])]
  const fresh={b:block('b','工具',{parent_id:'foreign'}),c:block('c','工具',{properties:{tagProp:[['工具']]}}),d:block('wrong','工具')}
  assert.deepEqual(refreshRixiArticleTags(rows,fresh,settings),{direct:0,fallback:4,removed:1})
  assert.deepEqual(rows.map(p=>p.tags),[['工具'],['阅读'],['思考'],['阅读']])
})

test('canonical tagItems and raw tags agree after catalog cache read', () => {
  const rows=[{...row('a',['工具','科研']),tagItems:[{name:'工具',color:'pink'},{name:'科研',color:'gray'}]},
    {...row('b',['软件']),tagItems:[]}]
  alignRixiTagFields(rows,[{name:'工具'}])
  assert.deepEqual(rows.map(p=>p.tags),[['工具'],[]])
  assert.deepEqual(rows[0].tagItems,[{name:'工具',color:'pink'}])
})

test('fingerprint is independent of row and tag order and excludes unpublished rows', () => {
  const a=[row('b',['思考','工具']),row('a',['阅读']),row('c',['工具'],'Draft')]
  const b=[row('a',['阅读']),row('b',['工具','思考'])]
  assert.deepEqual(rixiTagFingerprint(a),rixiTagFingerprint(b))
  assert.equal(rixiTagFingerprint(b).count,2)
  assert.notEqual(rixiTagFingerprint(b).hash,rixiTagFingerprint([row('b',['阅读']),row('a',['工具'])]).hash)
})

test('Rixi refresh is catalog-scoped, changes tags before index aggregation, header reads validated tags', () => {
  const read = path => readFileSync(new URL('../../'+path,import.meta.url),'utf8')
  const site=read('lib/db/SiteDataApi.js')
  assert.match(site,/if \(isRixiSite\) \{\s*const tagKey/)
  assert.ok(site.indexOf('refreshRixiArticleTags(collectionData') < site.indexOf('const tagOptions = getAllTags'))
  assert.match(site,/alignRixiTagFields\(data.allPages, data.tagOptions\)/)
  assert.match(site,/_rixi_tags_v2/)
  assert.match(read('themes/xuhome/components/ArticleInfo.js'),/Array\.isArray\(post\?\.tagItems\)/)
})
