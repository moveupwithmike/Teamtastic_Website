import {assertEquals,assertStringIncludes} from 'jsr:@std/assert@1'
import {state,reset,eventId,requestId} from './dependencies.ts'
let handler:any
const original=Deno.serve
Deno.serve=((fn:any)=>{handler=fn;return {} as any}) as typeof Deno.serve
try{await import('file:///private/tmp/eddy-attendee-worker-deployed/functions/sendScheduledEventEmail/index.ts')}finally{Deno.serve=original}
const body=()=>({communication_id:requestId,event_id:eventId,subject:'QA invitation',message:'Owner QA test',recipient_emails:['qa@example.invalid'],email_type:'invitation'})
const call=(payload:any,headers:any={authorization:'Bearer qa-session'})=>handler(new Request('http://qa.invalid/worker',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(payload)}))
function queued(){return {id:requestId,event_id:eventId,client_id:'qa-client',created_by_contact_id:'qa-contact',subject:'QA scheduled reminder',message:'QA only',communication_type:'reminder',recipients:['qa@example.invalid'],status:'scheduled',scheduled_for:'2000-01-01T00:00:00Z'}}
Deno.test('actual deployed handler claims, renders, sends and records one invitation; same request cannot duplicate it',async()=>{
 reset();let r=await call(body());assertEquals(r.status,200);assertEquals((await r.json()).status,'sent');assertEquals(state.tables.event_communications[0].provider_message_id,'qa-provider-receipt');assertEquals(state.sends.length,1);assertEquals(state.sends[0].options.idempotencyKey,'event-communication:'+requestId);assertStringIncludes(state.sends[0].payload.html,'2:00 PM');assertEquals(state.sends[0].payload.html.includes('NEVER-EXPOSE'),false)
 r=await call(body());assertEquals((await r.json()).duplicate,true);assertEquals(state.sends.length,1)
 r=await call({...body(),subject:'Different content'});assertEquals(r.status,409);assertEquals(state.sends.length,1)
})
Deno.test('ambiguous delivery stays held and a retry never sends a duplicate',async()=>{
 reset();state.behavior='ambiguous';assertEquals((await call(body())).status,409);assertEquals(state.tables.event_communications[0].status,'sending');assertEquals((await call(body())).status,409);assertEquals(state.sends.length,1)
})
Deno.test('definite provider rejection records failure without claiming accepted delivery',async()=>{
 reset();state.behavior='rejected';assertEquals((await call(body())).status,502);assertEquals(state.tables.event_communications[0].status,'failed');assertEquals((await call(body())).status,409);assertEquals(state.sends.length,1)
})
Deno.test('invalid user, wrong attendee and revoked organizer cannot send',async()=>{
 reset();assertEquals((await call(body(),{})).status,401);assertEquals((await call({...body(),recipient_emails:['outsider@example.invalid']})).status,403);state.tables.client_contacts[0].portal_role='viewer';assertEquals((await call(body())).status,403);assertEquals(state.sends.length,0)
})
Deno.test('scheduled reminder is claimed once; cancelled rows never send',async()=>{
 reset();state.tables.event_communications.push(queued());let r=await call({process_cron:true},{'x-webhook-secret':'qa-cron-secret'});assertEquals((await r.json()).sent,1);assertEquals(state.tables.event_communications[0].status,'sent');r=await call({process_cron:true},{'x-webhook-secret':'qa-cron-secret'});assertEquals((await r.json()).sent,0);assertEquals(state.sends.length,1)
 reset();state.tables.event_communications.push({...queued(),status:'cancelled'});await call({process_cron:true},{'x-webhook-secret':'qa-cron-secret'});assertEquals(state.sends.length,0)
})
Deno.test('delivery-time event cancellation, removed attendee and revoked organizer stop scheduled reminders',async()=>{
 for(const change of ['event','attendee','organizer']){reset();state.tables.event_communications.push(queued());if(change==='event')state.tables.events[0].status='cancelled';if(change==='attendee')state.tables.event_attendees=[];if(change==='organizer')state.tables.client_contacts[0].portal_role='viewer';await call({process_cron:true},{'x-webhook-secret':'qa-cron-secret'});assertEquals(state.sends.length,0);assertEquals(state.tables.event_communications[0].status,'failed')}
})
Deno.test('scheduled dispatch with a wrong cron secret performs no delivery',async()=>{
 reset();state.tables.event_communications.push(queued());assertEquals((await call({process_cron:true},{'x-webhook-secret':'wrong'})).status,403);assertEquals(state.sends.length,0);assertEquals(state.tables.event_communications[0].status,'scheduled')
})
