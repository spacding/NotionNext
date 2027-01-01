import {equal} from '../../../lib/rixi-notes/x-core.mjs'
import {active} from '../../../lib/rixi-notes/x-server'
import {complianceTick} from '../../../lib/rixi-notes/archive-server'
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Robots-Tag','noindex,nofollow')
  res.setHeader('Referrer-Policy','no-referrer')
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).end()}
  if(!active()||!process.env.X_COMPLIANCE_BEARER)return res.status(503).json({state:'disabled'})
  if(!process.env.CRON_SECRET||!equal(req.headers.authorization,'Bearer '+process.env.CRON_SECRET))return res.status(401).end()
  try{const result=await complianceTick();console.info('[rixi-archive] maintenance',result.state);return res.status(200).json(result)}
  catch(error){console.warn('[rixi-archive] maintenance failure',Number.isInteger(error?.status)?error.status:0);return res.status(502).json({state:'failed'})}
}
