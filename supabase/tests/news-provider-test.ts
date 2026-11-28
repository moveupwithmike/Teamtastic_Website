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
