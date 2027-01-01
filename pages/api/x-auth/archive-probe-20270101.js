import { put } from '@vercel/blob'
import { equal } from '../../../lib/rixi-notes/x-core.mjs'
import { runComplianceProbe, PROBE_FROM, PROBE_UNTIL } from '../../../lib/rixi-notes/compliance-probe.mjs'

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Robots-Tag','noindex,nofollow')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  const now=Date.now()
  if(now<PROBE_FROM||now>=PROBE_UNTIL)return res.status(410).json({state:'expired'})
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).end()}
  const production=process.env.VERCEL_ENV==='production'&&process.env.X_SYNC_ENABLED==='1'
  const authorized=Boolean(process.env.CRON_SECRET)&&equal(req.headers.authorization,'Bearer '+process.env.CRON_SECRET)
  const result=await runComplianceProbe({production,authorized,bearer:process.env.X_COMPLIANCE_BEARER,
    now:()=>now,claim:async()=>{
      // Blob's no-overwrite precondition is authoritative. On ANY uncertainty
      // the probe stops, rather than risking a second X call.
      try{
        await put('rixi/x-compliance-probe-20270101.json',JSON.stringify({attemptedAt:new Date(now).toISOString()}),
          {access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json',cacheControlMaxAge:60})
        return true
      }catch(error){
        if(error?.name==='BlobAlreadyExistsError'||error?.constructor?.name==='BlobAlreadyExistsError')return false
        throw error
      }
    }})
  return res.status(result.status).json({state:result.state,...(result.httpStatus!=null?{httpStatus:result.httpStatus}:{})})
}
