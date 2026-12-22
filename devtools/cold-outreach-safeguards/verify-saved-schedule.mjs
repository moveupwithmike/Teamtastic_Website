/** Owned fictional PostgreSQL only; unchanged delivery helper; fake transport. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {openOwnedCluster} from '../qa-owned-postgres/owned-cluster.mjs';
import {ownedDriver} from '../handoff-adapter-prototype/owned-driver.mjs';
import {savedSchedulePackage} from './saved-schedule-package.mjs';
const out=process.argv[2];if(!out)throw Error('New evidence path required');
try{await readFile(out);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
globalThis.fetch=()=>{throw Error('Provider calls forbidden');};
const result={status:'running',checks:[],external_calls:0,source_hashes:{},started:new Date().toISOString()};
const save=()=>writeFile(out,JSON.stringify(result,null,2)+'\n');
const load=async path=>{const s=await readFile(new URL('../../'+path,import.meta.url),'utf8');result.source_hashes[path]=createHash('sha256').update(s).digest('hex');return s;};
let owned,sql,service,active;const drivers=[];
async function driver(){const d=await ownedDriver(owned,{});drivers.push(d);return d;}
async function check(name,fn){try{const evidence=await fn();result.checks.push({name,status:'passed',...evidence});}catch(e){result.checks.push({name,status:'failed',code:e.code,error:owned?owned.cluster.scrub(e.message):e.message});throw e;}finally{await save();}}
async function seed(){
 await sql.unsafe('truncate public.cold_outreach_schedule_state,public.messages,public.outreach_drafts,public.marketing_email_attempts,public.marketing_email_handoff_claims,public.email_delivery_evidence,public.prospects,public.tasks,public.suppression_list,public.sequence_enrollments,public.sequence_steps,public.sequences,public.cold_outreach_history_reviews,public.cold_outreach_policy,public.production_record_classification_status,public.email_send_counters,public.agent_log cascade');
 const p=randomUUID(),d=randomUUID(),c=randomUUID(),seq=randomUUID(),enrollment=randomUUID();
 active={p,d,c,seq,enrollment,email:'fictional-'+p+'@example.invalid'};
 await sql`update public.system_config set master_enabled=false,prospecting_enabled=false,outbound_mode='off',outbound_auto_paused=false,active_sales_campaign_id=${c},sequence_followups_enabled=false`;
 await sql`insert into public.cold_outreach_policy values(true,'FICTIONAL-SAVED-DATES','America/New_York','11:00','13:00','2025-01-01','2028-12-31','{2026-12-25,2027-01-01}',3,4)`;
 await sql`insert into public.cold_outreach_history_reviews values(${active.email},true,'2029-01-01','fictional-owned-history')`;
 await sql`insert into public.prospects(id,email,status) values(${p},${active.email},'qualified')`;
 await sql`insert into public.sequences(id,name) values(${seq},'cold-outreach-followups-v1')`;
 await sql`insert into public.sequence_enrollments(id,sequence_id,prospect_id,status,current_step,next_action_at) values(${enrollment},${seq},${p},'active',0,now()-interval '30 days')`;
 for(const step of [2,3,4])await sql`insert into public.sequence_steps(sequence_id,step_number,delay_minutes,status) values(${seq},${step},1,'approved')`;
}
const now='2026-12-21T16:00:00Z',delivered='2026-12-18T16:30:00Z';
async function parent(step=1,{earlyDelivery=false,deferFinalize=false}={}){
 const d=randomUUID(),receipt='fictional-saved-'+randomUUID(),id=randomUUID();
 await sql`update public.sequence_enrollments set current_step=${step-1},status='active',next_action_at=now()-interval '1 day' where id=${active.enrollment}`;
 await sql`insert into public.outreach_drafts(id,prospect_id,subject,body_text,status,campaign_id,approved_at,approved_by,sequence_enrollment_id,sequence_step) values(${d},${active.p},'Approved fictional subject','Approved fictional body','sending',${active.c},now(),'fictional-owner',${active.enrollment},${step})`;
 await sql`insert into public.marketing_email_attempts(id,idempotency_key,kind,source_id,prospect_id,message,status,provider_message_id,accepted_at) values(${id},${id},'prospecting',${d},${active.p},${{from:'qa@example.invalid',to:active.email,subject:'Approved fictional subject',text:'Approved fictional body',start_followups:false}},'accepted',${receipt},now())`;
 if(earlyDelivery)await evidence(receipt,'provider_delivered',delivered);
 if(!deferFinalize){const [r]=await service`select public.finalize_marketing_email_attempt(${id}) r`;assert.equal(r.r.finalized,true);}
 return {id,d,receipt};
}
async function evidence(receipt,stage='provider_delivered',at=delivered,event=randomUUID(),connection=service){
 await connection`insert into public.email_delivery_evidence(provider_message_id,evidence_stage,evidence_source,source_event_id,evidence_reference,recorded_by,observed_at)
 values(${receipt},${stage},${stage==='api_accepted'?'resend_api':'resend_webhook'},${event},'fictional://verified-source','fictional',${at}) on conflict(evidence_source,source_event_id,evidence_stage) do nothing`;
 return event;
}
const refresh=async(when=now)=>(await service`select public.refresh_cold_outreach_schedule(${active.enrollment},${when}) r`)[0].r;
const enrollment=async()=>(await sql`select status,current_step,next_action_at,stopped_reason from public.sequence_enrollments where id=${active.enrollment}`)[0];
const snapshot=async()=>JSON.stringify(await sql`select (select jsonb_agg(to_jsonb(x) order by id) from public.outreach_drafts x) drafts,
 (select jsonb_agg(to_jsonb(x) order by id) from public.marketing_email_attempts x) attempts,
 (select jsonb_agg(to_jsonb(x) order by id) from public.messages x) messages,
 (select jsonb_agg(to_jsonb(x) order by id) from public.tasks x) tasks,
 (select to_jsonb(x) from public.system_config x where id) controls`);
try{
 owned=await openOwnedCluster({container:'supabase_db_teamtastic-r1-qa-p5z9cjbi',onEvidence:e=>result.lifecycle=e});await owned.createDatabase();
 sql=(await driver()).pool;service=(await driver()).pool;await service`set role service_role`;
 await sql.unsafe(await load('devtools/stop-before-send/fixture.sql'));
 await sql.unsafe(await load('supabase/migrations/20261123014159_reliable_marketing_email_history.sql'));
 const source=await load('supabase/migrations/20261122123257_restore_eddy_cancellation_and_email_evidence.sql');
 await sql.unsafe(source.slice(source.indexOf('create table public.email_delivery_evidence'),source.indexOf('create function public.record_email_delivery_evidence')));
 await sql.unsafe('create policy fictional_delivery_backend on public.email_delivery_evidence to service_role using(true) with check(true)');
 await sql.unsafe(await load('devtools/stop-before-send/review-artifact/prepare_marketing_email_handoff.sql'));
 await sql.unsafe(await load('devtools/cold-outreach-safeguards/review.sql'));
 const before=(await sql`select 'public.finalize_marketing_email_attempt(uuid)'::regprocedure::oid id`)[0].id;
 await load('devtools/cold-outreach-safeguards/saved-schedule.sql');await load('devtools/cold-outreach-safeguards/saved-schedule-package.mjs');
 const pkg=await savedSchedulePackage();result.package_sha256=createHash('sha256').update(pkg).digest('hex');await sql.unsafe(pkg);
 await check('finalizer identity and invoker permissions preserved; no minute-based stored date',async()=>{
  const [r]=await sql`select 'public.finalize_marketing_email_attempt(uuid)'::regprocedure::oid id,pg_get_functiondef('public.finalize_marketing_email_attempt(uuid)'::regprocedure) body`;
  assert.equal(r.id,before);assert.doesNotMatch(r.body,/accepted_at\+make_interval/);assert.match(r.body,/refresh_cold_outreach_schedule/);assert.match(r.body,/SECURITY INVOKER|LANGUAGE plpgsql/);
 });
 await check('API acceptance saves no premature follow-up date with all sending controls off',async()=>{await seed();const p=await parent();assert.equal((await enrollment()).next_action_at,null);const r=await refresh();assert.equal(r.reason,'confirmed_delivery_unavailable');assert.equal((await enrollment()).current_step,1);return {parent:p.receipt};});
 await check('delivery event persists three-business-day date rather than one-minute template delay',async()=>{await seed();const p=await parent();const before=await snapshot();await evidence(p.receipt);assert.equal((await enrollment()).next_action_at.toISOString(),'2026-12-23T16:30:00.000Z');assert.equal(await snapshot(),before);});
 await check('delivery before finalization is not lost',async()=>{await seed();await parent(1,{earlyDelivery:true});assert.equal((await enrollment()).next_action_at.toISOString(),'2026-12-23T16:30:00.000Z');});
 await check('late delivery starts the full business-day gap',async()=>{await seed();const p=await parent();await evidence(p.receipt,'provider_delivered','2026-12-21T16:30:00Z');await refresh('2026-12-22T16:00:00Z');assert.equal((await enrollment()).next_action_at.toISOString(),'2026-12-24T16:30:00.000Z');});
 await check('late approval/refresh moves to next allowed window beyond holiday and weekend',async()=>{await seed();const p=await parent();await evidence(p.receipt);await refresh('2026-12-24T19:00:00Z');assert.equal((await enrollment()).next_action_at.toISOString(),'2026-12-28T16:00:00.000Z');});
 await check('second delivery uses four business days',async()=>{await seed();const p1=await parent();await evidence(p1.receipt);const p2=await parent(2);assert.equal((await enrollment()).next_action_at,null);await evidence(p2.receipt,'provider_delivered','2026-12-18T16:30:00Z');await refresh();assert.equal((await enrollment()).next_action_at.toISOString(),'2026-12-24T16:30:00.000Z');});
 await check('third email completes sequence even when a fourth template exists',async()=>{await seed();await parent();await parent(2);await parent(3);const e=await enrollment();assert.equal(e.current_step,3);assert.equal(e.status,'completed');assert.equal(e.next_action_at,null);});
 for(const status of ['paused','completed','stopped_reply','stopped_suppressed','failed'])await check(status+' is never reactivated by delivery or refresh',async()=>{await seed();const p=await parent();await sql`update public.sequence_enrollments set status=${status},next_action_at=now(),stopped_reason='owner-stop' where id=${active.enrollment}`;await evidence(p.receipt);await refresh();const e=await enrollment();assert.equal(e.status,status);assert.equal(e.stopped_reason,'owner-stop');assert.equal(e.next_action_at,null);});
 for(const kind of ['reply','optout','bounce','complaint','booking'])await check(kind+' cancels saved follow-up date',async()=>{
  await seed();const p=await parent();await evidence(p.receipt);
  if(kind==='reply')await sql`insert into public.messages(prospect_id,direction,from_address,status) values(${active.p},'inbound',${active.email},'received')`;
  if(kind==='optout')await sql`insert into public.suppression_list(email,reason) values(${active.email},'unsubscribe')`;
  if(kind==='booking')await sql`insert into public.bookings(prospect_id,status) values(${active.p},'confirmed')`;
  if(kind==='bounce'||kind==='complaint')await evidence(p.receipt,kind==='bounce'?'provider_bounced':'provider_complained');
  const r=await refresh();assert.equal(r.outcome,'stopped');assert.equal((await enrollment()).next_action_at,null);
 });
 for(const kind of ['calendar','history','expired-history','parent-approval','recipient','pending-attempt','missing-step'])await check(kind+' uncertainty clears stale saved date without unsafe continuation',async()=>{
  await seed();const p=await parent();await evidence(p.receipt);
  if(kind==='calendar')await sql`delete from public.cold_outreach_policy`;
  if(kind==='history')await sql`delete from public.cold_outreach_history_reviews`;
  if(kind==='expired-history')await sql`update public.cold_outreach_history_reviews set verified_until='2025-01-01'`;
  if(kind==='parent-approval')await sql`update public.outreach_drafts set approved_at=null where id=${p.d}`;
  if(kind==='recipient')await sql`update public.prospects set email='different@example.invalid' where id=${active.p}`;
  if(kind==='pending-attempt')await sql`insert into public.marketing_email_attempts(idempotency_key,kind,source_id,prospect_id,message,status) values(${randomUUID()},'prospecting',${randomUUID()},${active.p},${{to:active.email}},'uncertain')`;
  if(kind==='missing-step')await sql`update public.sequence_steps set status='retired'`;
  assert.notEqual((await refresh()).outcome,'scheduled');assert.equal((await enrollment()).next_action_at,null);
 });
 await check('duplicate finalization and duplicate evidence preserve saved date and source records',async()=>{
  await seed();const p=await parent();const event=await evidence(p.receipt);const first=await enrollment(),before=await snapshot();
  await evidence(p.receipt,'provider_delivered',delivered,event);await service`select public.finalize_marketing_email_attempt(${p.id})`;
  assert.deepEqual(await enrollment(),first);assert.equal(await snapshot(),before);
 });
 await check('history/calendar corrections require explicit per-enrollment refresh and do not revive a stop',async()=>{
  await seed();const p=await parent();await evidence(p.receipt);await sql`update public.cold_outreach_policy set first_gap=4,version='FICTIONAL-CHANGED'`;
  await refresh();assert.equal((await enrollment()).next_action_at.toISOString(),'2026-12-24T16:30:00.000Z');
  await sql`update public.sequence_enrollments set status='stopped_reply',next_action_at=null where id=${active.enrollment}`;await refresh();assert.equal((await enrollment()).status,'stopped_reply');
 });
 await check('derived refresh failure holds date but preserves signed receipt and original history',async()=>{
  await seed();const p=await parent();const original=(await sql`select pg_get_functiondef('public.refresh_cold_outreach_schedule(uuid,timestamptz)'::regprocedure) body`)[0].body;
  const before=await snapshot();
  try{
   await sql.unsafe(`create or replace function public.refresh_cold_outreach_schedule(p_enrollment uuid,p_now timestamptz default clock_timestamp()) returns jsonb language plpgsql security invoker set search_path='' as $$begin raise exception 'fictional schedule fault' using errcode='P0001';end;$$`);
   await evidence(p.receipt);assert.equal((await enrollment()).next_action_at,null);
   assert.equal((await sql`select count(*)::int n from public.email_delivery_evidence where provider_message_id=${p.receipt}`)[0].n,1);
   assert.match((await sql`select reason from public.cold_outreach_schedule_state where enrollment_id=${active.enrollment}`)[0].reason,/schedule_refresh_failed:P0001/);
   assert.equal(await snapshot(),before);
  }finally{await sql.unsafe(original);}
 });
 await check('transaction rollback leaves no partial saved date or diagnostic change',async()=>{
  await seed();const p=await parent();await evidence(p.receipt);
  const readState=async()=>JSON.stringify(await sql`select to_jsonb(e) enrollment,to_jsonb(s) state from public.sequence_enrollments e join public.cold_outreach_schedule_state s on s.enrollment_id=e.id where e.id=${active.enrollment}`);
  const before=await readState(),rollback=Error('fictional-owned-rollback');
  try{await sql.begin(async tx=>{await tx`select public.refresh_cold_outreach_schedule(${active.enrollment},'2026-12-24T19:00Z')`;throw rollback;});}catch(e){if(e!==rollback)throw e;}
  assert.equal(await readState(),before);
 });
 async function waitForLock(pid){
  const until=Date.now()+1500;
  while(Date.now()<until){if((await sql`select exists(select 1 from pg_stat_activity where pid=${pid} and wait_event_type='Lock') waiting`)[0].waiting)return;await new Promise(r=>setTimeout(r,20));}
  throw Error('Expected owned recipient lock wait not observed');
 }
 for(const order of ['delivery-first','finalizer-first'])await check(order+' concurrent transactions preserve delivery wakeup and saved date',async()=>{
  await seed();const p=await parent(1,{deferFinalize:true});const d=await driver();const client=await d.pool.reserve();let pending;
  const pid=(await service`select pg_backend_pid() pid`)[0].pid;
  try{
   await client`begin`;await client`set local role service_role`;
   if(order==='delivery-first'){
    await evidence(p.receipt,'provider_delivered',delivered,randomUUID(),client);
    pending=service`select public.finalize_marketing_email_attempt(${p.id})`.execute();
   }else{
    await client`select public.finalize_marketing_email_attempt(${p.id})`;
    pending=evidence(p.receipt);
   }
   await waitForLock(pid);await client`commit`;await pending;
   assert.equal((await enrollment()).next_action_at.toISOString(),'2026-12-23T16:30:00.000Z');
  }finally{await client`rollback`.catch(()=>{});client.release();if(pending)await pending.catch(()=>{});}
 });
 for(const stop of ['reply','optout'])await check(stop+' transaction first prevents finalization from restoring a date',async()=>{
  await seed();const p=await parent(1,{deferFinalize:true});const d=await driver();const client=await d.pool.reserve();let pending;
  const pid=(await service`select pg_backend_pid() pid`)[0].pid;
  try{
   await client`begin`;await client`set local role service_role`;
   if(stop==='reply')await client`insert into public.messages(prospect_id,direction,from_address,status) values(${active.p},'inbound',${active.email},'received')`;
   else await client`insert into public.suppression_list(email,reason) values(${active.email},'unsubscribe')`;
   pending=service`select public.finalize_marketing_email_attempt(${p.id})`.execute();
   await waitForLock(pid);await client`commit`;await pending;
   const e=await enrollment();assert.equal(e.status,stop==='reply'?'stopped_reply':'stopped_suppressed');assert.equal(e.next_action_at,null);
   await evidence(p.receipt);assert.equal((await enrollment()).status,e.status);assert.equal((await enrollment()).next_action_at,null);
  }finally{await client`rollback`.catch(()=>{});client.release();if(pending)await pending.catch(()=>{});}
 });
 await check('schedule state is not dispatch authority and controls never change',async()=>{const [c]=await sql`select master_enabled,prospecting_enabled,outbound_mode from public.system_config`;assert.deepEqual(c,{master_enabled:false,prospecting_enabled:false,outbound_mode:'off'});result.final_controls=c;});
 for(const role of ['anon','authenticated'])await check(role+' cannot read/write schedule state or execute refresh',async()=>{const p=(await driver()).pool;await p.unsafe('set role '+role);for(const q of ['select * from public.cold_outreach_schedule_state',"insert into public.cold_outreach_schedule_state(enrollment_id,outcome,reason) values('00000000-0000-0000-0000-000000000001','hold','tamper')","update public.cold_outreach_schedule_state set reason='tamper'","select public.try_refresh_cold_outreach_schedule(null,now())","select public.refresh_cold_outreach_schedule(null,now())","select public.cold_outreach_touch_count(null,'test@example.invalid')"])await assert.rejects(p.unsafe(q),e=>e.code==='42501');});
 result.status='passed';
}catch(e){result.status='failed';result.failure=owned?owned.cluster.scrub(e.stack||e.message):e.message;result.database_error={code:e.code,where:e.where,position:e.position};process.exitCode=1;}
finally{for(const d of drivers)try{await d.close();}catch{result.driver_cleanup_failure=true;}if(owned){result.cleanup=await owned.close();if(!result.cleanup){result.status='blocked';process.exitCode=1;}}result.finished=new Date().toISOString();await save();}
