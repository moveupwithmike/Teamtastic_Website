import {fetchWebsiteNews,newsRetryAt,NewsCooldown} from '../functions/_shared/news-provider.ts';
function assert(v:unknown,m:string):asserts v{if(!v)throw Error(m);}
Deno.test('news Retry-After respects seconds, dates and safe fallback',()=>{
 const now=Date.parse('2026-11-23T12:00:00Z');
 assert(Date.parse(newsRetryAt('3600',now))===now+3600000,'long delay not truncated');
 assert(Date.parse(newsRetryAt('Mon, 23 Nov 2026 12:30:00 GMT',now))===now+1800000,'HTTP date respected');
 for(const v of [null,'bad','-1','Infinity','0'])assert(Date.parse(newsRetryAt(v,now))===now+900000,'invalid/zero header gets cooldown');
});
for(const mode of ['429','persist_error','reserve_error','cooldown','spacing','articles','invalid_receipt'])Deno.test('news request: '+mode,async()=>{
 let clock=Date.parse('2026-11-23T12:00:00Z'),calls=0,reserves=0;const writes:any[]=[];
 const db={rpc:async(name:string,args:any)=>{writes.push({name,args});if(name==='defer_website_news_requests')return{data:{saved:true,retry_at:args.p_not_before},error:mode==='persist_error'?{}:null};reserves++;if(mode==='reserve_error')return{data:null,error:{}};if(mode==='cooldown'||mode==='invalid_receipt'||(mode==='spacing'&&reserves===1))return{data:{allowed:false,reason:'provider_cooldown',retry_at:mode==='invalid_receipt'?'bad':new Date(clock+(mode==='spacing'?6000:900000)).toISOString()},error:null};return{data:{allowed:true},error:null};}};
 let error:any;try{await fetchWebsiteNews(db,new URL('https://example.invalid/news'),clock+90000,async()=>{calls++;return ['429','persist_error'].includes(mode)?new Response('limited',{status:429,headers:{'retry-after':'3600'}}):Response.json({articles:[]});},false,{now:()=>clock,sleep:async(ms)=>{assert(ms>=6000,'at least six seconds');clock+=ms;}});}catch(e){error=e;}
 if(['reserve_error','cooldown','invalid_receipt'].includes(mode))assert(calls===0,'failed/held claim makes no request');
 else assert(calls===1,'never immediately retries provider');
 if(mode==='429')assert(error instanceof NewsCooldown&&Date.parse(error.retryAt)===clock+3600000,'cooldown kept and returned');
 if(mode==='persist_error')assert(error?.message==='news_cooldown_save_failed','failed cooldown saving reported');
 if(mode==='spacing')assert(reserves===2&&!error,'short spacing waited and re-reserved');
});

for(const failure of [408,500,502,503,504,'network','timeout'])Deno.test('news outage pauses subsequent requests: '+failure,async()=>{
 const now=Date.parse('2026-11-30T12:00:00Z');let notBefore=0,calls=0,saves=0;
 const db={rpc:async(name:string,args:any)=>{
  if(name==='defer_website_news_requests'){saves++;notBefore=Math.max(notBefore,Date.parse(args.p_not_before));return{data:{saved:true,retry_at:new Date(notBefore).toISOString()},error:null};}
  return{data:notBefore>now?{allowed:false,reason:'provider_cooldown',retry_at:new Date(notBefore).toISOString()}:{allowed:true},error:null};
 }};
 const fetcher=async()=>{calls++;if(failure==='network')throw new TypeError('connection failed');if(failure==='timeout')throw new DOMException('timed out','TimeoutError');return new Response('temporarily unavailable',{status:Number(failure),headers:{'retry-after':'3600'}});};
 const timing={now:()=>now,sleep:async()=>{throw Error('long waits must not sleep');}};
 let first:any;try{await fetchWebsiteNews(db,new URL('https://example.invalid/news'),now+90000,fetcher as typeof fetch,false,timing);}catch(e){first=e;}
 assert(first instanceof NewsCooldown&&first.message==='news_provider_unavailable','outage must persist a distinct pause');
 assert(saves===1&&notBefore===now+(typeof failure==='number'?3600000:900000),'provider wait or safe fallback saved');
 try{await fetchWebsiteNews(db,new URL('https://example.invalid/news'),now+90000,fetcher as typeof fetch,false,timing);}catch(e){assert(e instanceof NewsCooldown,'subsequent request held');}
 assert(calls===1,'one provider request across both attempts');
});
