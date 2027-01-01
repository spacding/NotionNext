// Single, date-limited, private bootstrap. No publication, weekly lease reset,
// or additional request after any ambiguous outcome.
export const BOOTSTRAP_FROM=Date.parse('2027-01-01T09:10:00Z')
export const BOOTSTRAP_UNTIL=Date.parse('2027-01-02T12:00:00Z')
export const BOOTSTRAP_BUDGET=1000 // $1.00 conservative upper envelope, provider cap remains $2
export async function stageBootstrap({production,authorized,now=Date.now,readReceipt,readArchive,readAuth,saveAuth,exchange,runStep,logger=console}){
  const started=now()
  if(started<BOOTSTRAP_FROM||started>=BOOTSTRAP_UNTIL)return {state:'expired',status:410}
  if(!production)return {state:'disabled',status:503}
  if(!authorized)return {state:'unauthorized',status:401}
  // The accepted actual compliance job is a prerequisite: no history read if
  // the job did not create and upload. Completion is required before publish.
  const receipt=await readReceipt()
  if(!/^\d{1,19}$/.test(receipt?.jobId||'')||!Array.isArray(receipt.ids)||!receipt.ids.length||
     receipt.ids.length>25||receipt.ids.some(id=>!/^\d{1,19}$/.test(id)))return {state:'compliance-not-submitted',status:409}
  if(await readArchive())return {state:'already-staged',status:200}
  const saved=await readAuth()
  if(!saved?.value||typeof saved.etag!=='string'||!saved.etag)return {state:'not-authorized',status:409}
  let state=saved.value
  if(state.archiveBootstrap20270101Attempt)return {state:'already-attempted',status:200}
  // Same encrypted auth CAS object used by existing sync. This one-time job
  // cannot run again, even if storage or the paid request fails.
  state={...state,archiveBootstrap20270101Attempt:started}
  const claimed=await saveAuth(state,saved.etag)
  if(typeof claimed?.etag!=='string'||!claimed.etag)throw new Error('Uncertain lease')
  if(state.expiresAt<started+120000){
    const tokens=await exchange({grant_type:'refresh_token',refresh_token:state.refreshToken})
    state={...state,...tokens}
    await saveAuth(state,claimed.etag)
  }
  const outcome=await runStep(state,BOOTSTRAP_BUDGET)
  logger.info('[rixi-archive-bootstrap] result',outcome.state,outcome.posts||0,outcome.staged||0,outcome.photoCount||0,outcome.pages||0,outcome.estimatedUpperMills||0)
  return {...outcome,status:200}
}
