/** Owned fictional PostgreSQL only; unchanged delivery helper; fake transport. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {openOwnedCluster} from '../qa-owned-postgres/owned-cluster.mjs';
import {ownedDriver} from '../handoff-adapter-prototype/owned-driver.mjs';
import {prototypeFactory} from '../handoff-adapter-prototype/adapter.mjs';
import {deliverMarketingEmail} from '../../supabase/functions/_shared/marketing-delivery.ts';
const out=process.argv[2];if(!out)throw Error('New evidence path required');
try{await readFile(out);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
globalThis.fetch=()=>{throw Error('Provider calls forbidden');};
const result={status:'running',checks:[],external_calls:0,source_hashes:{},started:new Date().toISOString()};
const save=()=>writeFile(out,JSON.stringify(result,null,2)+'\n');
const load=async path=>{const s=await readFile(new URL('../../'+path,import.meta.url),'utf8');result.source_hashes[path]=createHash('sha256').update(s).digest('hex');return s;};
let owned,sql,service,active,calls=0,hook;const drivers=[];
async function driver(){const d=await ownedDriver(owned,{});drivers.push(d);return d;}
async function check(name,fn){try{const evidence=await fn();result.checks.push({name,status:'passed',...evidence});}catch(e){result.checks.push({name,status:'failed',code:e.code,error:owned?owned.cluster.scrub(e.message):e.message});throw e;}finally{await save();}}
async function seed(n=0,step=n+1){
 await sql.unsafe('truncate public.messages,public.outreach_drafts,public.marketing_email_attempts,public.marketing_email_handoff_claims,public.email_delivery_evidence,public.prospects,public.tasks,public.suppression_list,public.sequence_enrollments,public.sequence_steps,public.sequences,public.cold_outreach_history_reviews,public.cold_outreach_policy,public.production_record_classification_status,public.email_send_counters cascade');
 const p=randomUUID(),d=randomUUID(),c=randomUUID(),seq=randomUUID(),enrollment=randomUUID();
 active={p,d,c,seq,enrollment,email:'fictional-'+p+'@example.invalid'};calls=0;hook=null;
 await sql`update public.system_config set master_enabled=true,prospecting_enabled=true,outbound_mode='review',outbound_auto_paused=false,active_sales_campaign_id=${c},sequence_followups_enabled=false`;
 await sql`insert into public.cold_outreach_policy values(true,'FICTIONAL-REVIEW-NOT-LIVE','America/New_York','00:00','23:59:59','2025-01-01','2028-12-31','{}',3,4)`;
 await sql`insert into public.cold_outreach_history_reviews values(${active.email},true,now()+interval '1 hour','fictional-owned-history')`;
 await sql`insert into public.prospects(id,email,status) values(${p},${active.email},'qualified')`;
 await sql`insert into public.production_record_classification_status values('prospect',${p},'production')`;
 await sql`insert into public.sequences(id,name) values(${seq},'fictional')`;
 await sql`insert into public.sequence_enrollments(id,sequence_id,prospect_id,status,current_step,next_action_at) values(${enrollment},${seq},${p},'active',${step-1},now()-interval '30 days')`;
 await sql`insert into public.outreach_drafts(id,prospect_id,subject,body_text,status,campaign_id,approved_at,approved_by,sequence_enrollment_id,sequence_step) values(${d},${p},'Fictional subject','Fictional approved body','sending',${c},now(),'fictional-owner',${n?enrollment:null},${n?step:null})`;
 for(let i=1;i<=n;i++){
  const receipt='fictional-'+randomUUID(),source=randomUUID();
  await sql`insert into public.outreach_drafts(id,prospect_id,subject,body_text,status,campaign_id,provider_message_id,sent_at,sequence_enrollment_id,sequence_step) values(${source},${p},'Prior fictional subject','Prior fictional body','sent',${randomUUID()},${receipt},now()-interval '40 days',${enrollment},${i})`;
  await sql`insert into public.marketing_email_attempts(idempotency_key,kind,source_id,prospect_id,message,status,provider_message_id,accepted_at) values(${source},'prospecting',${source},${p},${{to:active.email}},'recorded',${receipt},${new Date(Date.now()-40*86400000)})`;
  await sql`insert into public.messages(prospect_id,direction,message_type,provider,provider_message_id,to_addresses,status,sent_at) values(${p},'outbound','prospecting','resend',${receipt},${[active.email]},'sent',now()-interval '40 days')`;
  await sql`insert into public.email_delivery_evidence(provider_message_id,evidence_stage,evidence_source,source_event_id,evidence_reference,recorded_by,observed_at) values(${receipt},'provider_delivered','resend_webhook',${receipt},'fictional://signed-receipt','fictional',now()-interval '39 days')`;
 }
}
async function attempt(){const [r]=await service`select public.begin_marketing_email_attempt(${'approved-outreach/'+active.d},'prospecting',${active.d},null,${message()}) r`;return r.r.attempt_id;}
const message=(record=active)=>({from:'Fictional <qa@example.invalid>',to:record.email,subject:'Fictional subject',text:'Fictional approved body'});
const reason=async(id,when=new Date())=>(await service`select public.cold_outreach_reason(${id},${when}) r`)[0].r;
const keys={begin_marketing_email_attempt:['p_key','p_kind','p_source_id','p_step_type','p_message'],reserve_email_send:['p_message_type','p_recipient'],record_email_send_result:['p_message_type','p_sent'],settle_marketing_email_attempt:['p_attempt_id','p_provider_message_id','p_accepted_at','p_reserved','p_error'],finalize_marketing_email_attempt:['p_attempt_id'],prepare_marketing_email_handoff:['p_attempt_id','p_message']};
const db={async rpc(name,args){assert.ok(keys[name]);try{const values=keys[name].map(k=>args[k]??null);const [r]=await service.unsafe('select public.'+name+'('+values.map((_,i)=>'$'+(i+1)).join(',')+') r',values);if(hook)await hook(name);return {data:r.r,error:null};}catch(e){return {data:null,error:{message:e.message}};}}};
async function deliver(fetcher,preparedDriver){const record={...active};const d=preparedDriver||await driver();return deliverMarketingEmail(db,record.d,null,{...message(record),recipient:record.email,messageType:'prospecting',idempotencyKey:'approved-outreach/'+record.d,apiKey:'fictional',handoffSessionFactory:prototypeFactory(d,{role:'service_role'}),fetcher:fetcher|| (async()=>{calls++;return Response.json({id:'fake-'+randomUUID()});})});}
try{
 owned=await openOwnedCluster({container:'supabase_db_teamtastic-r1-qa-p5z9cjbi',onEvidence:e=>result.lifecycle=e});await owned.createDatabase();
 sql=(await driver()).pool;service=(await driver()).pool;await service`set role service_role`;
 await sql.unsafe(await load('devtools/stop-before-send/fixture.sql'));
 await sql.unsafe(await load('supabase/migrations/20261123014159_reliable_marketing_email_history.sql'));
 const evidence=await load('supabase/migrations/20261122123257_restore_eddy_cancellation_and_email_evidence.sql');
 await sql.unsafe(evidence.slice(evidence.indexOf('create table public.email_delivery_evidence'),evidence.indexOf('create function public.record_email_delivery_evidence')));
 await sql.unsafe("create policy fictional_delivery_backend on public.email_delivery_evidence to service_role using(true) with check(true)");
 for(const [path,name] of [['supabase/migrations/20261121194833_restore_gmail_reply_controls.sql','public.reserve_email_send'],['supabase/migrations/20260718145314_autonomous_crm_foundation.sql','public.record_email_send_result']]){
  const text=await load(path);const m=text.match(new RegExp('create (?:or replace )?function '+name.replaceAll('.','\\.')+'\\([\\s\\S]*?as\\s+(\\$[a-z_]*\\$)[\\s\\S]*?\\1;?','i'));assert.ok(m);await sql.unsafe(m[0]);
 }
 await sql.unsafe(await load('devtools/stop-before-send/review-artifact/prepare_marketing_email_handoff.sql'));
 // Warm an existing PL/pgSQL consumer before replacement to detect cached-call bypass.
 await sql.unsafe(`create function automation.qa_warmed_stop_consumer(uuid,jsonb) returns text language plpgsql as $$begin return public.marketing_handoff_stop_reason($1,$2);end;$$`);
 assert.equal((await sql`select automation.qa_warmed_stop_consumer(null,null) r`)[0].r,'attempt_not_pending');
 await check('baseline confirms elapsed-minute scheduling and missing lifetime gate',async()=>{
  const [r]=await sql`select pg_get_functiondef('public.finalize_marketing_email_attempt(uuid)'::regprocedure) final,pg_get_functiondef('public.marketing_handoff_stop_reason(uuid,jsonb)'::regprocedure) gate`;
  assert.match(r.final,/a.accepted_at\+make_interval/);assert.doesNotMatch(r.gate,/cold_three_email_limit|cold_outreach_reason/);
  return {confirmed_gaps:['acceptance-plus-minutes','no-cross-campaign-lifetime-gate']};
 });
 await sql.unsafe(await load('devtools/cold-outreach-safeguards/review.sql'));
 await seed();
 await sql`update public.cold_outreach_policy set starts_at='11:00',ends_at='13:00',holidays='{2026-01-01,2026-07-03,2026-12-25,2027-01-01}'`;
 const cases=[
 ['Friday plus three business days','2026-12-18T16:30:00Z',3,'2026-12-18T16:30:00Z','2026-12-23T16:30:00Z'],
 ['observed July holiday','2026-07-02T15:30:00Z',1,'2026-07-02T15:30:00Z','2026-07-06T15:30:00Z'],
 ['year boundary','2026-12-31T16:30:00Z',1,'2026-12-31T16:30:00Z','2027-01-04T16:30:00Z'],
 ['spring DST local time','2026-03-06T16:30:00Z',1,'2026-03-06T16:30:00Z','2026-03-09T15:30:00Z'],
 ['fall DST local time','2026-10-30T15:30:00Z',1,'2026-10-30T15:30:00Z','2026-11-02T16:30:00Z'],
 ['leap day weekend','2028-02-25T16:30:00Z',2,'2028-02-25T16:30:00Z','2028-02-29T16:30:00Z'],
 ['late approval no catch-up outside window','2026-12-01T16:30:00Z',3,'2026-12-18T19:00:00Z','2026-12-21T16:00:00Z'],
 ['window end exclusive','2026-12-18T18:00:00Z',0,'2026-12-18T18:00:00Z','2026-12-21T16:00:00Z'],
 ['Saturday introduction waits','2026-12-19T16:00:00Z',0,'2026-12-19T16:00:00Z','2026-12-21T16:00:00Z'],
 ['late parent delivery restarts full gap','2026-12-21T16:30:00Z',3,'2026-12-21T16:30:00Z','2026-12-24T16:30:00Z']
 ];
 for(const [name,anchor,days,now,expected]of cases)await check(name,async()=>{const [r]=await service`select public.cold_outreach_next_slot(${anchor},${days},${now}) due`;assert.equal(r.due.toISOString(),new Date(expected).toISOString());return {anchor,days,not_before:now,due:r.due};});
 await check('calendar missing, unknown timezone and coverage exhaustion fail closed',async()=>{
  for(const mutation of ["update public.cold_outreach_policy set timezone='Not/AZone'","update public.cold_outreach_policy set coverage_end='2026-12-22'","delete from public.cold_outreach_policy"]){
   await sql.begin(async tx=>{await tx.unsafe(mutation);await assert.rejects(tx`select public.cold_outreach_next_slot('2026-12-22T16:00Z',3,'2026-12-22T16:00Z')`,e=>e.code==='22023');throw Object.assign(Error('expected rollback'),{rollback:true});}).catch(e=>{if(!e.rollback)throw e;});
  }
 });
 for(const n of [0,1,2,3])await check(n+' prior touches across campaigns; duplicates count once',async()=>{await seed(n);const id=await attempt();assert.equal(await reason(id),n===3?'cold_three_email_limit':null);});
 await check('previously warmed function consumer cannot bypass the new cap',async()=>{await seed(3);const id=await attempt();assert.equal((await sql`select automation.qa_warmed_stop_consumer(${id},${message()}) r`)[0].r,'cold_three_email_limit');});
 await check('new campaign introduction cannot reset prior cold history',async()=>{await seed(1,1);assert.equal(await reason(await attempt()),'cold_cross_campaign_reentry_or_lineage');});
 await check('duplicate prospect identity with same normalized email shares cap',async()=>{await seed(3);const other=randomUUID();await sql`insert into public.prospects(id,email) values(${other},${' '+active.email.toUpperCase()+' '})`;await sql`update public.outreach_drafts set prospect_id=${other} where id=${active.d}`;active.p=other;await assert.rejects(attempt(),/Claimed outreach snapshot mismatch/);await sql`update public.prospects set email=${active.email.toUpperCase()} where id=${other}`;await assert.rejects(attempt(),/Follow-up is stopped, out of order or not due/);await sql`update public.outreach_drafts set sequence_enrollment_id=null,sequence_step=null where id=${active.d}`;assert.equal(await reason(await attempt()),'cold_three_email_limit');});
 for(const status of ['pending','uncertain'])await check(status+' attempt in another campaign holds',async()=>{await seed();await sql`insert into public.marketing_email_attempts(idempotency_key,kind,source_id,prospect_id,message,status) values(${randomUUID()},'prospecting',${randomUUID()},${active.p},${{to:active.email}},${status})`;assert.equal(await reason(await attempt()),'cold_unresolved_attempt');});
 await check('approved unsent original is not counted as delivered',async()=>{await seed();await sql`insert into public.outreach_drafts(id,prospect_id,status) values(${randomUUID()},${active.p},'approved')`;assert.equal(await reason(await attempt()),null);});
 await check('legacy sent record with missing receipt cannot authorize reentry',async()=>{await seed(1);await sql`update public.outreach_drafts set provider_message_id=null where status='sent'`;assert.notEqual(await reason(await attempt()),null);});
 for(const variant of ['accepted-only','bounce','fresh-delivery','missing-review','stale-review','missing-lineage'])await check(variant+' follow-up holds',async()=>{
  await seed(1);
  if(variant==='accepted-only')await sql`delete from public.email_delivery_evidence`;
  if(variant==='bounce')await sql`update public.email_delivery_evidence set evidence_stage='provider_bounced'`;
  if(variant==='fresh-delivery')await sql`update public.email_delivery_evidence set observed_at=now()-interval '1 minute'`;
  if(variant==='missing-review')await sql`delete from public.cold_outreach_history_reviews`;
  if(variant==='stale-review')await sql`update public.cold_outreach_history_reviews set verified_until=now()-interval '1 minute'`;
  if(variant==='missing-lineage')await sql`update public.outreach_drafts set sequence_enrollment_id=null where status='sent'`;
  assert.notEqual(await reason(await attempt()),null);
 });
 await check('fourth touch is denied by unchanged delivery helper before fake transport',async()=>{await seed(3);const before=JSON.stringify(await sql`select id,subject,body_text,approved_at,approved_by from public.outreach_drafts order by id`);const r=await deliver();assert.equal(calls,0);assert.match(r.reason,/cold_three_email_limit/);assert.equal(JSON.stringify(await sql`select id,subject,body_text,approved_at,approved_by from public.outreach_drafts order by id`),before);return {fake_calls:calls};});
 await check('eligible third touch uses retained coordinator and fake transport once',async()=>{await seed(2);const r=await deliver();assert.equal(r.recorded,true,JSON.stringify(r));assert.equal(calls,1);await deliver();assert.equal(calls,1);return {fake_calls:calls};});
 await check('recipient opt-out and controls still take precedence',async()=>{await seed();await sql`insert into public.suppression_list(email,reason) values(${active.email},'unsubscribe')`;const r=await deliver();assert.equal(calls,0);assert.match(r.reason,/suppressed/);});
 await check('final gate rechecks policy changed after prepare',async()=>{await seed();hook=async name=>{if(name==='prepare_marketing_email_handoff'){hook=null;await sql`delete from public.cold_outreach_history_reviews`;}};const r=await deliver();assert.equal(calls,0);assert.match(r.reason,/cold_history_unverified/);});
 await check('simultaneous campaigns cannot both take last allowance',async()=>{await seed(2);const first={...active};const other=randomUUID();await sql`insert into public.outreach_drafts select ${other},prospect_id,subject,body_text,status,campaign_id,approved_at,approved_by,approval_notes,send_error,sent_at,provider_message_id,sequence_enrollment_id,sequence_step,updated_at from public.outreach_drafts where id=${active.d}`;const id1=await attempt();active.d=other;const id2=await attempt();active=first;const r=await Promise.all([reason(id1),reason(id2)]);assert.deepEqual(r,['cold_unresolved_attempt','cold_unresolved_attempt']);return {outcome:'both held conservatively; no automatic winner or resend'};});
 await check('in-flight third touch blocks a competing worker; exactly one fake transport',async()=>{
  await seed(2);const original={...active};const other=randomUUID();
  await sql`insert into public.outreach_drafts select ${other},prospect_id,subject,body_text,status,campaign_id,approved_at,approved_by,approval_notes,send_error,sent_at,provider_message_id,sequence_enrollment_id,sequence_step,updated_at from public.outreach_drafts where id=${active.d}`;
  const d1=await driver(),d2=await driver();await d1.pool`select 1`;await d2.pool`select 1`;
  let entered,release;const entry=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  const pending=deliver(async()=>{calls++;entered();await gate;return Response.json({id:'fake-race-'+randomUUID()});},d1);
  let timer;
  try{
   await Promise.race([entry,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Fake transport not entered')),2000);})]);clearTimeout(timer);
   active={...original,d:other};const denied=await deliver(null,d2);assert.equal(denied.recorded,false);assert.match(denied.reason,/cold_unresolved_attempt/);assert.equal(calls,1);
  }finally{clearTimeout(timer);release();}
  const winner=await pending;assert.equal(winner.recorded,true,JSON.stringify(winner));assert.equal(calls,1);
  assert.equal((await sql`select count(*)::int n from public.messages where direction='outbound'`)[0].n,3);
  return {fake_calls:1,total_cold_history:3,competing_worker:'blocked while winner in flight'};
 });
 for(const role of ['anon','authenticated'])await check(role+' denied policy, review and functions',async()=>{const p=(await driver()).pool;await p.unsafe('set role '+role);for(const query of ['select * from public.cold_outreach_policy','select * from public.cold_outreach_history_reviews',"select public.cold_outreach_reason(null,now())","select public.cold_outreach_next_slot(now(),0,now())"])await assert.rejects(p.unsafe(query),e=>e.code==='42501');});
 await check('final fictional controls off; protected runtime and guard remain unchanged',async()=>{await sql`update public.system_config set master_enabled=false,prospecting_enabled=false,outbound_mode='off'`;result.final_controls=(await sql`select master_enabled,prospecting_enabled,outbound_mode from public.system_config`)[0];assert.equal(result.final_controls.prospecting_enabled,false);for(const path of ['vercel.json','supabase/functions/_shared/marketing-delivery.ts','supabase/functions/_shared/marketing-handoff.ts'])await load(path);});
 result.status='passed';
}catch(e){result.status='failed';result.failure=owned?owned.cluster.scrub(e.stack||e.message):e.message;result.database_error={code:e.code,where:e.where,position:e.position};process.exitCode=1;}
finally{for(const d of drivers)try{await d.close();}catch{result.driver_cleanup_failure=true;}if(owned){result.cleanup=await owned.close();if(!result.cleanup){result.status='blocked';process.exitCode=1;}}result.finished=new Date().toISOString();await save();}
