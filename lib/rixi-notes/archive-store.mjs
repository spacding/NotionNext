// Distinct private object, CAS against the exact read revision. Never touches
// auth or the existing rolling snapshot.
const ARCHIVE = 'rixi/x-archive-v1.json'
const MAX_BYTES=4*1024*1024
// HTTP may return a quoted ETag; the metadata API may return the same
// strong validator unquoted. Never accept a weak or malformed tag.
function strongTag(value) {
  if(typeof value!=='string'||value.startsWith('W/'))return null
  const tag=value.startsWith('"')&&value.endsWith('"')?value.slice(1,-1):value
  return tag && !/[\x00-\x20\x7f"]/u.test(tag)?tag:null
}
export function createArchiveStore({get,put,head}) {
  async function readArchive({forWrite=false}={}) {
    // A content-coded representation may have another ETag: request the
    // stored identity representation when obtaining a write precondition.
    const result=await get(ARCHIVE,{access:'private',useCache:false,...(forWrite?{headers:{'accept-encoding':'identity'}}:{})})
    if (!result) return null
    if (result.statusCode!==200 || !result.stream || typeof result.blob?.etag!=='string') throw new Error('Archive storage unavailable')
    const reader=result.stream.getReader(), chunks=[]
    let total=0
    try {
      while (true) {
        const {done,value}=await reader.read()
        if (done) break
        total+=value.byteLength
        if(total>MAX_BYTES) {await reader.cancel();throw new Error('Archive too large')}
        chunks.push(value)
      }
    } finally {reader.releaseLock()}
    const value=JSON.parse(Buffer.concat(chunks,total).toString('utf8'))
    if (value?.version!==1 || !Array.isArray(value.posts)) throw new Error('Invalid archive object')
    if(!forWrite)return {value,etag:result.blob.etag}
    // Compare metadata to the *same representation actually read*. Never
    // replace a stale read's validator with the latest HEAD blindly.
    const tag=strongTag(result.blob.etag)
    if(!tag||typeof head!=='function')throw new Error('Unverified archive revision')
    const meta=await head(ARCHIVE)
    const canonical=strongTag(meta?.etag)
    if(!canonical||canonical!==tag)throw new Error('Archive revision mismatch')
    return {value,etag:meta.etag}
  }
  async function writeArchive(value,etag) {
    if (etag!==null && (typeof etag!=='string'||!etag)) throw new Error('Missing archive precondition')
    const body=JSON.stringify(value)
    if(Buffer.byteLength(body)>MAX_BYTES) throw new Error('Archive too large')
    return put(ARCHIVE,body,{access:'private',addRandomSuffix:false,contentType:'application/json',cacheControlMaxAge:60,
      ...(etag!==null?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false})})
  }
  return {readArchive,readArchiveForWrite:()=>readArchive({forWrite:true}),writeArchive}
}

