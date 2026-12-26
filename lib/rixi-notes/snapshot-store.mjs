// Pure storage adapter: injected Blob operations keep the failure paths testable
// without live credentials, remote writes, or X requests.
const POSTS = 'rixi/x-posts-v1.json'
const OPTIONS = { access: 'private', addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 }

const ERROR_TYPES = {
  BlobNotFoundError: 'not-found',
  BlobPreconditionFailedError: 'precondition',
  BlobAccessError: 'access',
  BlobServiceNotAvailableError: 'service-unavailable',
  BlobStoreNotFoundError: 'store-not-found',
  BlobStoreSuspendedError: 'store-suspended',
  BlobRequestAbortedError: 'aborted',
  BlobBadRequestError: 'bad-request',
  BlobTooManyRequestsError: 'rate-limit',
  BlobUnknownError: 'unknown',
  TimeoutError: 'timeout',
  AbortError: 'aborted'
}

function safeCode(error) {
  for (const name of [error?.name, error?.constructor?.name]) {
    if (typeof name === 'string' && Object.hasOwn(ERROR_TYPES, name)) return ERROR_TYPES[name]
  }
  return 'unknown'
}
function safeStatus(error) {
  const n = error?.status ?? error?.statusCode
  return Number.isInteger(n) && n >= 100 && n <= 599 ? n : 0
}

export class SnapshotFault extends Error {
  constructor(stage, error, category) {
    super('Snapshot storage operation failed')
    this.name = 'SnapshotFault'
    this.stage = stage
    this.category = category || safeCode(error)
    this.status = safeStatus(error)
  }
}

export function snapshotDiagnostic(error, fallback = 'save-snapshot') {
  return error instanceof SnapshotFault
    ? [error.stage, error.status, error.category]
    : [fallback, safeStatus(error), safeCode(error)]
}

export function createSnapshotStore({ get, head, put, isNotFound }) {
  async function readPosts() {
    let result
    try {
      result = await get(POSTS, { access: 'private', useCache: false })
    } catch (error) {
      throw new SnapshotFault('snapshot-read', error)
    }
    if (!result) return null
    if (result.statusCode !== 200 || !result.stream) {
      throw new SnapshotFault('snapshot-read', { statusCode: result.statusCode }, 'invalid-response')
    }
    try {
      const value = await new Response(result.stream).json()
      if (!value || !Array.isArray(value.posts)) {
        throw new SnapshotFault('snapshot-decode', null, 'invalid-schema')
      }
      return { value, etag: result.blob?.etag }
    } catch (error) {
      if (error instanceof SnapshotFault) throw error
      throw new SnapshotFault('snapshot-decode', error, 'invalid-json')
    }
  }

  async function savePosts(value) {
    // Metadata, not the old JSON body, supplies the current ETag. A malformed
    // body or stale CDN read must not prevent a freshly verified snapshot
    // from replacing it. Never overwrite an existing object without an ETag.
    let metadata
    try {
      metadata = await head(POSTS)
    } catch (error) {
      if (!isNotFound(error)) throw new SnapshotFault('snapshot-metadata', error)
      metadata = null
    }
    if (metadata && (typeof metadata.etag !== 'string' || !metadata.etag.trim())) {
      throw new SnapshotFault('snapshot-metadata', null, 'missing-etag')
    }
    try {
      return await put(POSTS, JSON.stringify(value), {
        ...OPTIONS,
        ...(metadata ? { allowOverwrite: true, ifMatch: metadata.etag } : {})
      })
    } catch (error) {
      throw new SnapshotFault('snapshot-write', error)
    }
  }
  return { readPosts, savePosts }
}
