// Temporary helper for this preview: capture only public dependency lock changes.
// The real install is performed by the project's existing Vercel CI, not by this helper.
const fs=require('node:fs')
const crypto=require('node:crypto')
const zlib=require('node:zlib')
const baseline=require('./rixi-lock-audit-baseline.json')
const lock=fs.readFileSync('yarn.lock','utf8')
const parts=lock.split('\n\n')
const keys=parts.map(p=>p.split('\n')[0])
if(new Set(keys).size!==keys.length)throw Error('ambiguous lock key')
function hash(s){let v=2166136261;for(let i=0;i<s.length;i++)v=Math.imul(v^s.charCodeAt(i),16777619);return (v>>>0).toString(16)}
const changed=parts.filter(p=>baseline[p.split('\n')[0]]!==hash(p))
for(const part of changed){
  for(const m of part.matchAll(/resolved "([^"]+)"/g)){
    const u=new URL(m[1])
    if(u.protocol!=='https:'||!['registry.npmjs.org','registry.yarnpkg.com','registry.npmmirror.com'].includes(u.hostname)||u.username||u.password||u.search||!/^#[a-f0-9]{40}$/.test(u.hash)&&u.hash!=='')throw Error('Unexpected lock resolution; refusing capture')
  }
}
const next=JSON.parse(fs.readFileSync('node_modules/next/package.json','utf8')).version, axios=JSON.parse(fs.readFileSync('node_modules/axios/package.json','utf8')).version
if(next!=='15.5.31'||axios!=='1.21.0')throw Error('Unexpected installed security patch version')
const sha=crypto.createHash('sha256').update(lock).digest('hex')
const data=zlib.gzipSync(JSON.stringify({keys,changed,sha})).toString('base64')
const chunks=data.match(/.{1,600}/g)||[]
console.log('[rixi-lock] verified', next, axios, 'changes',changed.length,'chunks',chunks.length,'sha',sha)
for(let i=0;i<chunks.length;i++) console.log('[rixi-lock-delta] '+(i+1)+'/'+chunks.length+' '+chunks[i])
