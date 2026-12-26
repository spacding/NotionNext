import { createHash } from 'node:crypto'

const idKey = value => String(value || '').replace(/-/g, '').toLowerCase()
const validPost = row => row?.type === 'Post' && ['Published','Invisible'].includes(row.status)
const getNames = list => [...new Set(Array.isArray(list) ? list.filter(name => typeof name === 'string' && name.length > 0) : [])]
const optionMap = options => new Map((Array.isArray(options) ? options : [])
  .filter(option => typeof option?.value === 'string' && option.value)
  .map(option => [option.value, option.color || 'gray']))

// Notion's collection response can carry old multi-select labels absent
// from the current schema. Re-read direct per-page records only to refresh
// article tags; do not change their visibility, access, slugs or content.
export function refreshRixiArticleTags(rows, freshBlocks, { tagKey, tagOptions, collectionId, decode }) {
  const options = optionMap(tagOptions)
  const blocks = new Map(Object.entries(freshBlocks || {}).map(([key, block]) => [idKey(key), block]))
  let direct = 0, fallback = 0, removed = 0
  for (const row of rows || []) {
    if (!validPost(row)) continue
    const fresh = blocks.get(idKey(row.id))
    let raw = getNames(row.tags)
    if (tagKey && fresh?.type === 'page' && fresh.alive !== false &&
        idKey(fresh.id) === idKey(row.id) && idKey(fresh.parent_id) === idKey(collectionId) &&
        fresh.properties && typeof fresh.properties === 'object' && Array.isArray(fresh.properties.title)) {
      try {
        // Missing multi-select values in a complete page record are empty.
        const value = fresh.properties[tagKey]
        if (value != null && !Array.isArray(value)) throw new Error('Invalid tag property')
        raw = getNames(value?.length ? String(decode(value) || '').split(',') : [])
        direct++
      } catch {
        fallback++
      }
    } else {
      fallback++
    }
    const names = raw.filter(name => options.has(name))
    removed += raw.length - names.length
    row.tags = names
    row.tagItems = names.map(name => ({ name, color: options.get(name) }))
  }
  return { direct, fallback, removed }
}

// Keep legacy cached raw arrays and the already-validated tagItems in sync.
// This prevents deleted/unknown labels leaking into article links, filters,
// related-post calculation or search. Only apply to the owner's catalog.
export function alignRixiTagFields(rows, tagOptions) {
  const valid = new Set((Array.isArray(tagOptions) ? tagOptions : [])
    .map(option => option?.name).filter(name => typeof name === 'string'))
  for (const row of rows || []) {
    if (row?.type !== 'Post') continue
    const items = Array.isArray(row.tagItems)
      ? row.tagItems.filter(tag => valid.has(tag?.name)) : []
    const names = getNames(items.map(tag => tag.name))
    row.tags = names
    row.tagItems = names.map(name => items.find(tag => tag.name === name))
  }
  return rows
}

// Log a deterministic aggregate fingerprint only; do not expose article
// metadata or contents. All published assignments can be compared with an
// independent read of the same Notion catalog.
export function rixiTagFingerprint(rows) {
  const values = (rows || []).filter(row => row?.type === 'Post' && row.status === 'Published')
    .map(row => [idKey(row.id), getNames(row.tags).sort()])
    .sort((a,b) => a[0].localeCompare(b[0]))
  return { count: values.length, hash: createHash('sha256').update(JSON.stringify(values)).digest('hex') }
}
