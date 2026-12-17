import {assertEquals,assert} from 'jsr:@std/assert@1';
import {handleGmailRequest,replyText} from '../functions/ingest-gmail-replies/handler.ts';
type MailPart = { mimeType: string; filename?: string; body?: { data: string }; parts?: MailPart[] };
const encoded = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
function fixture(failInsert=false, options:{body?:string;automated?:boolean;paginated?:boolean;payload?:MailPart;tokenStatuses?:number[];apiFailures?:{match:string;statuses:number[]};mailbox?:string;stateFailure?:boolean;enabled?:boolean}={}){
 for(const key of ['GMAIL_CLIENT_ID','GMAIL_CLIENT_SECRET','GMAIL_REFRESH_TOKEN'])Deno.env.set(key,'test');
 if(options.mailbox)Deno.env.set('GMAIL_MAILBOX',options.mailbox);else Deno.env.delete('GMAIL_MAILBOX');
 const inserts:Record<string,unknown>[]=[];let state:Record<string,unknown>|null=null;const requests:string[]=[];const stateWrites:Array<{mailbox:unknown;mutation:Record<string,unknown>}>=[];const logs:Record<string,unknown>[]=[];const sleeps:number[]=[];let tokenAttempt=0;let apiAttempt=0;
 const client={from(table:string){
  const filters:Record<string,unknown>={};let mutation:Record<string,unknown>|null=null;
  const q={select(){return q;},eq(k:string,v:unknown){filters[k]=v;return q;},in(){return q;},limit(){return q;},insert(v:Record<string,unknown>){mutation=v;return q;},update(v:Record<string,unknown>){mutation=v;return q;},upsert(v:Record<string,unknown>){mutation=v;return q;},single(){return resolve();},maybeSingle(){return resolve();},then(f:(r:unknown)=>unknown){return resolve().then(f);}};
  function resolve(){let data:unknown=null;let error:unknown=null;
   if(table==='system_config')data={master_enabled:true,gmail_ingestion_enabled:options.enabled!==false,gmail_llm_classification_enabled:false};
   if(table==='mailbox_sync_state'){if(mutation){stateWrites.push({mailbox:mutation.mailbox||filters.mailbox,mutation});if(options.stateFailure)error={message:'state write failed'};else state={...state,...mutation};}data=state;}
   if(table==='agent_log'&&mutation)logs.push(mutation);
   if(table==='prospects')data={id:'prospect-1',source:'inbound'};
   if(table==='messages'){
    if(mutation){if(failInsert)error={message:'message write failed'};else inserts.push(mutation);}
    else if(filters.provider_message_id&&inserts.some(x=>x.provider_message_id===filters.provider_message_id))data={id:'existing'};
   }
   return Promise.resolve({data,error});
  }return q;
 }};
 const fetcher=async(input:string|URL|Request)=>{const url=String(input);requests.push(url);let data:unknown={};
  if(url.includes('oauth2')){const status=options.tokenStatuses?.[tokenAttempt++]||200;if(status!==200)return Response.json({error:status===400?'invalid_grant':'internal_failure'},{status});data={access_token:'test-access'};}
  else if(options.apiFailures && url.includes(options.apiFailures.match) && (options.apiFailures.statuses[apiAttempt++]||200)!==200){return Response.json({error:{message:'untrusted provider body'}},{status:options.apiFailures.statuses[apiAttempt-1]});}
  else if(url.endsWith('/profile'))data={emailAddress:'owner@example.com'};
  else if(url.includes('format=full'))data={id:'gmail-1',internalDate:String(Date.now()),payload:{...(options.payload || {mimeType:'text/plain',body:{data:encoded(options.body||'Please unsubscribe me.')}}),headers:[{name:'From',value:'Buyer <buyer@example.com>'},{name:'Subject',value:'Re: game show'},...(options.automated?[{name:'Auto-Submitted',value:'auto-replied'}]:[])]}};
  else data={messages:[{id:'gmail-1'}],...(options.paginated&&!url.includes('pageToken=')?{nextPageToken:'page-two'}:{})};
  return Response.json(data);
 };
 const run=()=>handleGmailRequest(new Request('https://example.test/gmail',{method:'POST'}),{createClient:()=>client,fetcher,authorize:async()=>null,serviceAuthorized:async()=>false,sleep:async(ms:number)=>{sleeps.push(ms)}} as never);
 return{run,inserts,requests,state:()=>state,stateWrites,logs,sleeps};
}
Deno.test('Gmail identity, real parsing, opt-out classification, and duplicate receipt handling',async()=>{
 const f=fixture();assertEquals((await f.run()).status,200);assertEquals(f.inserts.length,1);assertEquals(f.inserts[0].classification,'unsubscribe');assertEquals(f.state()?.mailbox,'owner@example.com');assertEquals(f.state()?.status,'healthy');
 await f.run();assertEquals(f.inserts.length,1);assert(f.requests.some(url=>url.includes('after%3A')));
});
Deno.test('Gmail persistence failure is visible and does not report a healthy checkpoint',async()=>{
 const f=fixture(true);assertEquals((await f.run()).status,500);assertEquals(f.state()?.status,'error');assertEquals(f.state()?.last_synced_at,undefined);
});
Deno.test('quoted unsubscribe footers do not override the actual new reply',()=>{
 assertEquals(replyText('Sounds good!\nOn Monday, Michael wrote:\nPlease unsubscribe'), 'Sounds good!');
 assertEquals(replyText('Please unsubscribe\n> Our old email'), 'Please unsubscribe');
});

Deno.test('out-of-office replies still enter reply controls',async()=>{
 const f=fixture(false,{body:'I am out of the office until next week.',automated:true});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts.length,1);assertEquals(f.inserts[0].classification,'out_of_office');
});
Deno.test('Gmail pagination persists its cursor and completes before marking healthy',async()=>{
 const f=fixture(false,{paginated:true});await f.run();assertEquals(f.state()?.status,'syncing');assertEquals(f.state()?.last_synced_at,null);
 await f.run();assert(f.requests.some(url=>url.includes('pageToken=page-two')));assertEquals(f.state()?.status,'healthy');assertEquals(f.inserts.length,1);
});

Deno.test('HTML Gmail quotes do not turn a new pricing reply into an opt-out',async()=>{
 const f=fixture(false,{payload:{mimeType:'text/html',body:{data:encoded('<div>Can you send pricing?</div><div class="gmail_quote gmail_quote_container">On Monday Michael wrote: <div>Please unsubscribe</div></div>')}}});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts[0].body_text,'Can you send pricing?');assertEquals(f.inserts[0].classification,'pricing_request');
});
Deno.test('HTML Outlook quoted history keeps its line boundaries for reply extraction',async()=>{
 const f=fixture(false,{payload:{mimeType:'text/html',body:{data:encoded('<p>Can we book a call?</p><div>From: Michael &lt;michael@example.com&gt;</div><div>Sent: Monday</div><div>Please unsubscribe</div>')}}});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts[0].body_text,'Can we book a call?');assertEquals(f.inserts[0].classification,'booking_request');
});
Deno.test('a real opt-out below a quoted block is retained',async()=>{
 const f=fixture(false,{payload:{mimeType:'text/html',body:{data:encoded('<blockquote><div>Would you like pricing?</div></blockquote><p>Please unsubscribe me.</p>')}}});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts[0].body_text,'Please unsubscribe me.');assertEquals(f.inserts[0].classification,'unsubscribe');
});
Deno.test('nested plain reply wins over an earlier HTML alternative',async()=>{
 const f=fixture(false,{payload:{mimeType:'multipart/mixed',parts:[{mimeType:'text/html',body:{data:encoded('<p>Old unsubscribe footer</p>')}},{mimeType:'multipart/alternative',parts:[{mimeType:'text/plain',body:{data:encoded('Can we book a call?')}}]}]}});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts[0].body_text,'Can we book a call?');assertEquals(f.inserts[0].classification,'booking_request');
});
Deno.test('text attachments are not mistaken for the customer reply',async()=>{
 const f=fixture(false,{payload:{mimeType:'multipart/mixed',parts:[{mimeType:'text/plain',filename:'old-notes.txt',body:{data:encoded('Please unsubscribe')}},{mimeType:'text/html',body:{data:encoded('<p>Can you send pricing?</p>')}}]}});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts[0].body_text,'Can you send pricing?');assertEquals(f.inserts[0].classification,'pricing_request');
});

Deno.test('HTML numeric entities preserve a real opt-out and a non-ASCII name',async()=>{
 const f=fixture(false,{payload:{mimeType:'text/html',body:{data:encoded('<p>Please unsubscr&#105;be me. — José</p>')}}});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts[0].body_text,'Please unsubscribe me. — José');assertEquals(f.inserts[0].classification,'unsubscribe');
});
Deno.test('forwarded email attachments do not override the new HTML reply',async()=>{
 const f=fixture(false,{payload:{mimeType:'multipart/mixed',parts:[{mimeType:'message/rfc822',parts:[{mimeType:'text/plain',body:{data:encoded('Please unsubscribe')}}]},{mimeType:'text/html',body:{data:encoded('<p>Can you send pricing?</p>')}}]}});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts[0].body_text,'Can you send pricing?');assertEquals(f.inserts[0].classification,'pricing_request');
});
Deno.test('nested quote blocks and void tags do not swallow a new reply after the quote',async()=>{
 const f=fixture(false,{payload:{mimeType:'text/html',body:{data:encoded('<div class=\'gmail_quote_container\'><blockquote><div>Old text<br><img src="old">Please unsubscribe</div></blockquote></div><p>Can we book a call?</p>')}}});
 assertEquals((await f.run()).status,200);assertEquals(f.inserts[0].body_text,'Can we book a call?');assertEquals(f.inserts[0].classification,'booking_request');
});

Deno.test('unverified identity never creates or updates a pretend syncing mailbox',async()=>{
 const f=fixture();await f.run();assert(f.stateWrites.length>0);assert(f.stateWrites.every(write=>write.mailbox==='owner@example.com'));
});
Deno.test('transient OAuth server errors recover within the same bounded poll',async()=>{
 const f=fixture(false,{tokenStatuses:[500,503,200]});assertEquals((await f.run()).status,200);assertEquals(f.requests.filter(url=>url.includes('oauth2')).length,3);assertEquals(f.sleeps,[250,500]);assertEquals(f.logs.filter(log=>log.outcome==='failed').length,0);assertEquals(f.state()?.status,'healthy');
});
Deno.test('exhausted OAuth retries record a failure without inventing a mailbox',async()=>{
 const f=fixture(false,{tokenStatuses:[500,500,500]});assertEquals((await f.run()).status,500);assertEquals(f.requests.filter(url=>url.includes('oauth2')).length,3);assertEquals(f.stateWrites,[]);assertEquals(f.logs[0].outcome,'failed');assertEquals(f.logs[0].error,'Google OAuth HTTP 500: internal_failure');
});
Deno.test('invalid refresh authorization is not retried and remains visible',async()=>{
 const f=fixture(false,{tokenStatuses:[400]});assertEquals((await f.run()).status,500);assertEquals(f.requests.length,1);assertEquals(f.sleeps,[]);assertEquals(f.stateWrites,[]);assertEquals(f.logs[0].outcome,'failed');
});
Deno.test('configured identity mismatch never scans or marks a different mailbox healthy',async()=>{
 const f=fixture(false,{mailbox:'different@example.com'});assertEquals((await f.run()).status,500);assertEquals(f.requests.length,2);assertEquals(f.stateWrites.length,1);assertEquals(f.stateWrites[0].mailbox,'different@example.com');assertEquals(f.state()?.status,'error');assertEquals(f.inserts.length,0);
});
Deno.test('verified sync-state persistence failure cannot report a completed poll',async()=>{
 const f=fixture(false,{stateFailure:true});assertEquals((await f.run()).status,500);assertEquals(f.inserts.length,0);assertEquals(f.logs[0].outcome,'failed');assertEquals(f.state(),null);
});

Deno.test('missing OAuth configuration is visible without writing a fictitious mailbox',async()=>{
 const f=fixture();Deno.env.delete('GMAIL_REFRESH_TOKEN');assertEquals((await f.run()).status,503);assertEquals(f.requests,[]);assertEquals(f.stateWrites,[]);assertEquals(f.logs[0].error,'Gmail OAuth secrets are incomplete');
});
Deno.test('a configured mailbox reports missing OAuth configuration on its own row',async()=>{
 const f=fixture(false,{mailbox:'owner@example.com'});Deno.env.delete('GMAIL_REFRESH_TOKEN');assertEquals((await f.run()).status,503);assertEquals(f.state()?.status,'not_configured');assertEquals(f.stateWrites[0].mailbox,'owner@example.com');
});
Deno.test('Google throttling is not retried immediately',async()=>{
 const f=fixture(false,{tokenStatuses:[429]});assertEquals((await f.run()).status,500);assertEquals(f.requests.length,1);assertEquals(f.sleeps,[]);assertEquals(f.logs[0].outcome,'failed');
});
Deno.test('disabled ingestion leaves provider and mailbox state untouched',async()=>{
 const f=fixture(false,{enabled:false});const response=await f.run();assertEquals(response.status,200);assertEquals((await response.json()).reason,'gmail_ingestion_disabled');assertEquals(f.requests,[]);assertEquals(f.stateWrites,[]);assertEquals(f.inserts,[]);
});
Deno.test('unsigned requests cannot reach the database or provider',async()=>{
 const response=await handleGmailRequest(new Request('https://example.test/gmail',{method:'POST'}),{authorize:async()=>new Response('Unauthorized',{status:401}),serviceAuthorized:async()=>false,createClient:()=>{throw Error('Database must not be reached');},fetcher:()=>{throw Error('Provider must not be reached');}} as never);assertEquals(response.status,401);
});

for(const match of ['/profile','messages?','format=full']){
 Deno.test(`transient Gmail read errors recover with bounded retries: ${match}`,async()=>{
  const f=fixture(false,{apiFailures:{match,statuses:[500,503,200]}});
  assertEquals((await f.run()).status,200);assertEquals(f.sleeps,[1000,2000]);
  assertEquals(f.requests.filter(url=>url.includes(match)).length,3);
  assertEquals(f.inserts.length,1);assertEquals(f.state()?.status,'healthy');
  assertEquals(f.logs.filter(log=>log.outcome==='failed').length,0);
  assert(f.requests.every(url=>url.includes('oauth2')||url.includes('/profile')||url.includes('/messages')));
 });
}
for(const status of [401,403,404,429]){
 Deno.test(`non-transient Gmail read rejection is not retried: ${status}`,async()=>{
  const f=fixture(false,{apiFailures:{match:'messages?',statuses:[status]}});
  assertEquals((await f.run()).status,500);assertEquals(f.sleeps,[]);
  assertEquals(f.requests.filter(url=>url.includes('messages?')).length,1);
  assertEquals(f.inserts.length,0);assertEquals(f.state()?.status,'error');
  assertEquals(f.state()?.last_synced_at,undefined);
  assertEquals(f.logs[0].error,`Gmail API HTTP ${status}`);
 });
}
Deno.test('exhausted Gmail reads preserve failure and recover on a later poll without duplicates',async()=>{
 const f=fixture(false,{apiFailures:{match:'format=full',statuses:[503,503,503]}});
 assertEquals((await f.run()).status,500);assertEquals(f.sleeps,[1000,2000]);
 assertEquals(f.requests.filter(url=>url.includes('format=full')).length,3);
 assertEquals(f.inserts.length,0);assertEquals(f.state()?.status,'error');
 assertEquals(f.state()?.last_synced_at,undefined);assertEquals(f.logs[0].error,'Gmail API HTTP 503');
 assertEquals((await f.run()).status,200);assertEquals(f.inserts.length,1);
 assertEquals((await f.run()).status,200);assertEquals(f.inserts.length,1);
 assertEquals(f.state()?.status,'healthy');assertEquals(f.logs[0].outcome,'failed');
});
