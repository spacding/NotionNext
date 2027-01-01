// Distinct private object, CAS against the exact read revision. Never touches
// auth or the existing rolling snapshot.
const ARCHIVE = 'rixi/x-archive-v1.json'
const MAX_BYTES=4*1024*1024
export function createArchiveStore({get,put}) {
  async function readArchive() {
    const result=await get(ARCHIVE,{access:'private',useCache:false})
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
    return {value,etag:result.blob.etag}
  }
  async function writeArchive(value,etag) {
    if (etag!==null && (typeof etag!=='string'||!etag)) throw new Error('Missing archive precondition')
    const body=JSON.stringify(value)
    if(Buffer.byteLength(body)>MAX_BYTES) throw new Error('Archive too large')
    return put(ARCHIVE,body,{access:'private',addRandomSuffix:false,contentType:'application/json',cacheControlMaxAge:60,
      ...(etag!==null?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false})})
  }
  return {readArchive,writeArchive}
}
