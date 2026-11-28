export class NewsCooldown extends Error {
 constructor(public retryAt:string,public http:number|null=null){super('news_provider_cooldown');}
}
export class NewsBudgetReached extends Error {}
// Respect numeric and HTTP-date Retry-After. Never shorten a provider's wait.
export function newsRetryAt(header:string|null,now=Date.now()) {
 const raw=header?.trim()||'';
 const delay=/^\d+(\.\d+)?$/.test(raw)?Number(raw)*1000:null;
 const parsed=delay===null&&raw?Date.parse(raw):NaN;
 const time=delay!==null?now+delay:parsed;
 return new Date(Number.isFinite(time)&&time>now?Math.max(time,now+6000):now+15*60_000).toISOString();
}
export async function fetchWebsiteNews(db:any,url:URL,deadline:number,fetcher:typeof fetch,diagnostic=false,timing={now:()=>Date.now(),sleep:(ms:number)=>new Promise<void>(r=>setTimeout(r,ms))}) {
 for(let gateAttempt=0;gateAttempt<2;gateAttempt++){
  const {data,error}=await db.rpc('reserve_website_news_request',{p_diagnostic:diagnostic});
  if(error||!data)throw Error('news_request_reservation_failed');
  if(!data.allowed){
   if(data.reason!=='provider_cooldown')throw Error(String(data.reason||'news_request_not_allowed'));
   const delay=Date.parse(data.retry_at)-timing.now();
   if(!Number.isFinite(delay))throw Error('news_cooldown_receipt_invalid');
   if(gateAttempt||delay>6500||timing.now()+Math.max(0,delay)>=deadline)throw new NewsCooldown(data.retry_at);
   await timing.sleep(Math.max(0,delay));continue;
  }
  const remaining=deadline-timing.now();if(remaining<=0)throw new NewsBudgetReached('news_run_budget_reached');
  const response=await fetcher(url,{headers:{Accept:'application/json','User-Agent':'TeamtasticSignalResearch/1.0'},redirect:'error',signal:AbortSignal.timeout(Math.min(25000,remaining))});
  if(response.status===429){
   const retryAt=newsRetryAt(response.headers.get('retry-after'),timing.now());
   await response.body?.cancel();
   const saved=await db.rpc('defer_website_news_requests',{p_not_before:retryAt});
   if(saved.error||saved.data?.saved!==true)throw Error('news_cooldown_save_failed');
   throw new NewsCooldown(saved.data.retry_at||retryAt,429);
  }
  if(!response.ok){await response.body?.cancel();throw Error(`GDELT ${response.status}`);}
  return response;
 }
 throw Error('news_reservation_retry_exhausted');
}
