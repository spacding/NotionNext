// 日汐博客: trusted image origins only; never send arbitrary external URLs
// through the application server's image optimizer. Normal external img tags,
// Notion's own image mapping, and local mirrored X photos remain unchanged.
const IMAGE_HOSTS = [
  'www.notion.so', 'app.notion.com', 'notion.so',
  'img.notionusercontent.com', 'file.notion.so',
  'secure.notion-static.com', 'prod-files-secure.s3.us-west-2.amazonaws.com',
  'images.unsplash.com', 'avatars.githubusercontent.com', 'raw.githubusercontent.com',
  'user-images.githubusercontent.com', 'blog.sunmrc.com'
]
const remotePatterns = IMAGE_HOSTS.map(hostname => ({ protocol:'https', hostname }))

// Keep RSS/Notes public reads available for reader integrations, but do not grant
// general-purpose cross-origin credentialed or write access to all routes.
const commonHeaders = [
  { key:'X-Content-Type-Options', value:'nosniff' },
  { key:'Referrer-Policy', value:'strict-origin-when-cross-origin' },
  { key:'X-Frame-Options', value:'SAMEORIGIN' },
  { key:'Permissions-Policy', value:'camera=(), microphone=(), geolocation=()' },
  { key:'Strict-Transport-Security', value:'max-age=31536000' },
  { key:'Content-Security-Policy', value:"frame-ancestors 'self'; base-uri 'self'; object-src 'none'" }
]
const publicReadHeaders = [
  { key:'Access-Control-Allow-Origin', value:'*' },
  { key:'Access-Control-Allow-Methods', value:'GET, HEAD, OPTIONS' }
]
module.exports={remotePatterns, commonHeaders, publicReadHeaders}
