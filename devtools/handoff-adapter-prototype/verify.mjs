import {savedSchedulePackage} from '../cold-outreach-safeguards/saved-schedule-package.mjs';
import {preparePostTransitionNet} from '../pg-net-permission-review/post-transition-fixture.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { openOwnedCluster } from '../qa-owned-postgres/owned-cluster.mjs';
import { ownedDriver } from './owned-driver.mjs';
import { prototypeFactory } from './adapter.mjs';
import { withCoordinatedHandoff } from '../../supabase/functions/_shared/marketing-handoff.ts';
import { deliverMarketingEmail } from '../../supabase/functions/_shared/marketing-delivery.ts';
import { startupStep } from './startup-diagnostics.mjs';
const out = process.argv[2];
const modes=process.argv.slice(3);
if(new Set(modes).size!==modes.length||modes.some(x=>!['--post-transition','--cadence','--saved-schedule'].includes(x)))throw Error('Unknown local test mode');
const postTransition=modes.includes('--post-transition'),cadence=modes.includes('--cadence'),savedSchedule=modes.includes('--saved-schedule');
if(savedSchedule&&!cadence)throw Error('Saved schedule mode requires cadence fixture');
let netFixture;
if (!out) throw Error('A new local evidence path is required');
try { await readFile(out); throw Error('Existing evidence refused'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
globalThis.fetch = () => { throw Error('Real provider activity forbidden'); };
const result = { status: 'running', checks: [], provider_calls: 0, fixtures: 'fictional only', started: new Date().toISOString() };
result.source_hashes={};
for(const name of ['verify.mjs','adapter.mjs','owned-driver.mjs','startup-diagnostics.mjs','schema-replay.sql','package-lock.json'])result.source_hashes[name]=createHash('sha256').update(await readFile(new URL('./'+name,import.meta.url))).digest('hex');
const save = () => writeFile(out, JSON.stringify(result, null, 2)+'\n');
let owned, adminDriver, serviceDriver, adapterDriver;
const drivers = new Set();
async function driver(options) { const d = await ownedDriver(owned, options); drivers.add(d); return d; }
async function phase(name, fn) {
  const item={name,started:new Date().toISOString(),status:'running'};
  (result.operation_phases ||= []).push(item);await save();
  try {const value=await fn();item.status='passed';return value;}
  catch(e){item.status='failed';item.code=e.code;item.error=owned.cluster.scrub(e.message);throw e;}
  finally {item.finished=new Date().toISOString();await save();}
}
async function check(name, fn) { try { const info = await fn(); result.checks.push({ name, status: 'passed', ...info }); } catch (e) { result.checks.push({ name, status: 'failed', error: owned.cluster.scrub(e.message) }); throw e; } finally { await save(); } }
try {
  const startup = (phase, fn) => startupStep(result, phase, fn, { sanitize: text => owned ? owned.cluster.scrub(text) : text, persist: save });
  owned = await startup('open_owned_cluster', () => openOwnedCluster({ container: 'supabase_db_teamtastic-r1-qa-p5z9cjbi', onEvidence: e => { result.lifecycle = e; } }));
  await startup('create_owned_database', () => owned.createDatabase());
  if(postTransition)await check('post-transition 32-role net fixture preserves existing permissions',async()=>{netFixture=await preparePostTransitionNet(owned);result.net_transition=netFixture.evidence;});
  adminDriver = await startup('construct_owned_driver_and_verify_identity', () => driver());
  const sql = adminDriver.pool;
  await check('real driver connects only to the verified owned database', async () => {
    const [r] = await sql`select current_database() db,current_setting('cluster_name') cluster`;
    assert.equal(r.db, owned.database); assert.equal(r.cluster, owned.cluster.name);
  });
  const fixture = await readFile(new URL('./schema-replay.sql', import.meta.url), 'utf8');
  result.schema_sha256 = createHash('sha256').update(fixture).digest('hex');
  await check('captured tables, constraints, generated columns, views and existing triggers install locally', async () => {
    await sql.unsafe(fixture);
    const [r] = await sql`select count(*)::int count from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth') and c.relkind='r'`;
    assert.equal(r.count, 35);
  });
  const handoff = await readFile(new URL('../stop-before-send/review-artifact/prepare_marketing_email_handoff.sql', import.meta.url), 'utf8');
  await sql.unsafe(handoff);
  if(cadence){
    const evidence=await readFile(new URL('../../supabase/migrations/20261122123257_restore_eddy_cancellation_and_email_evidence.sql',import.meta.url),'utf8');
    const ddl=evidence.slice(evidence.indexOf('create table public.email_delivery_evidence'),evidence.indexOf('create function public.record_email_delivery_evidence'));
    const candidate=await readFile(new URL('../cold-outreach-safeguards/review.sql',import.meta.url),'utf8');
    result.cadence_source_hashes={delivery_evidence_ddl:createHash('sha256').update(ddl).digest('hex'),candidate:createHash('sha256').update(candidate).digest('hex')};
    await sql.unsafe(ddl);await sql.unsafe('create policy fictional_delivery_backend on public.email_delivery_evidence to service_role using(true) with check(true)');
    await sql.unsafe(candidate);
    if(savedSchedule){
      const pkg=await savedSchedulePackage();result.saved_schedule_package_sha256=createHash('sha256').update(pkg).digest('hex');await sql.unsafe(pkg);
      await check('saved schedule functions remain invoker-only and backend-only with RLS',async()=>{
        const names=['public.refresh_cold_outreach_schedule(uuid,timestamptz)','public.try_refresh_cold_outreach_schedule(uuid,timestamptz)','public.cold_outreach_touch_count(uuid,text,uuid,uuid)','public.finalize_marketing_email_attempt(uuid)'];
        for(const signature of names){
          assert.equal((await sql`select prosecdef from pg_proc where oid=${signature}::regprocedure`)[0].prosecdef,false);
          for(const role of ['anon','authenticated'])assert.equal((await sql`select has_function_privilege(${role},${signature},'EXECUTE') ok`)[0].ok,false);
          assert.equal((await sql`select has_function_privilege('service_role',${signature},'EXECUTE') ok`)[0].ok,true);
        }
        assert.equal((await sql`select relrowsecurity from pg_class where oid='public.cold_outreach_schedule_state'::regclass`)[0].relrowsecurity,true);
        for(const role of ['anon','authenticated'])for(const permission of ['SELECT','INSERT','UPDATE'])assert.equal((await sql`select has_table_privilege(${role},'public.cold_outreach_schedule_state',${permission}) ok`)[0].ok,false);
      });
    }
  }
  serviceDriver = await driver();
  await serviceDriver.pool`set role service_role`;
  adapterDriver = await driver();
  await check('reserved driver transaction retains identity and releases a completed transaction', async () => {
    const s = await prototypeFactory(adminDriver, { role: 'service_role' })();
    await s.begin(); await s.rollback(); await s.close();
    const [r] = await sql`select 1 ok`; assert.equal(r.ok, 1);
  });
  for (const [file, name] of [['20261121194833_restore_gmail_reply_controls.sql','public.reserve_email_send'],['20260718145314_autonomous_crm_foundation.sql','public.record_email_send_result']]) {
    const text = await readFile(new URL('../../supabase/migrations/'+file, import.meta.url),'utf8');
    const match = text.match(new RegExp('create (?:or replace )?function '+name.replaceAll('.','\\.')+'\\([\\s\\S]*?as\\s+(\\$[a-z_]*\\$)[\\s\\S]*?\\1;?','i'));
    assert.ok(match); await sql.unsafe(match[0].replace(/;?$/, ';'));
    await sql.unsafe('revoke all on function '+name+(name.includes('reserve')?'(text,text)':'(text,boolean)')+' from public,anon,authenticated;grant execute on function '+name+(name.includes('reserve')?'(text,text)':'(text,boolean)')+' to service_role;');
  }
  const service = serviceDriver.pool;
  const rpcKeys = {
    begin_marketing_email_attempt:['p_key','p_kind','p_source_id','p_step_type','p_message'],
    reserve_email_send:['p_message_type','p_recipient'], record_email_send_result:['p_message_type','p_sent'],
    settle_marketing_email_attempt:['p_attempt_id','p_provider_message_id','p_accepted_at','p_reserved','p_error'],
    finalize_marketing_email_attempt:['p_attempt_id'],prepare_marketing_email_handoff:['p_attempt_id','p_message'],
  };
  const db = { async rpc(name,args) {
    assert.ok(rpcKeys[name]);
    try {
      // Postgres.js v4 serializes JSONB according to the server's parameter type.
      // Passing JSON.stringify(object) here would encode a JSON string, losing fields.
      const values=rpcKeys[name].map(k=>args[k]??null);
      const [row]=await service.unsafe('select public.'+name+'('+values.map((_,i)=>'$'+(i+1)).join(',')+') result',values);
      return {data:row.result,error:null};
    } catch(e) {return {data:null,error:{message:e.message}};}
  }};
  let active;
  async function seed() {
    // All objects and enabled fields exist ONLY in this independently owned fictional DB.
    const tables=(await readFile(new URL('./schema-metadata.json',import.meta.url),'utf8'));
    const captured=JSON.parse(tables).schema.tables;
    await sql.unsafe('truncate '+captured.map(t=>'"'+t.schema+'"."'+t.relname+'"').concat('public.escalation_rules','public.marketing_email_handoff_claims').join(',')+' restart identity cascade');
    const p=randomUUID(),c=randomUUID(),draft=randomUUID(),seq=randomUUID(),enrollment=randomUUID();
    active={p,c,draft,seq,enrollment,email:'fictional-'+p+'@example.invalid',calls:0};
    if(cadence){
      await sql.unsafe('truncate public.cold_outreach_policy,public.cold_outreach_history_reviews,public.email_delivery_evidence');
      await sql`insert into public.cold_outreach_policy values(true,'FICTIONAL-REGRESSION-NOT-LIVE','America/New_York','00:00','23:59:59','2025-01-01','2028-12-31','{}',3,4)`;
      await sql`insert into public.cold_outreach_history_reviews values(${active.email},true,now()+interval '1 hour','fictional-owned-regression-history')`;
    }
    await sql`insert into public.eddie_campaigns(id,offer,landing_path,assets,created_by,research_status,approved_at,approved_by) values(${c},'Fictional replay offer','/fictional','{}','fictional-owner','researching',now(),'fictional-owner')`;
    await sql`insert into public.system_config(id,master_enabled,prospecting_enabled,outbound_mode,outbound_auto_paused,active_sales_campaign_id,phase4_escalation_enabled,sequence_followups_enabled) values(true,true,true,'review',false,${c},false,false)`;
    await sql`insert into public.prospects(id,full_name,email) values(${p},'[EDDY QA] Fictional adapter prospect',${active.email})`;
    await sql`insert into public.production_record_classifications(record_type,record_id,classification,reason,actor) values('prospect',${p},'production','Positive-branch fictional fixture only','fictional-owner')`;
    await sql`insert into public.final_production_certifications(started_by,status) values('fictional-owner','passed')`;
    await sql`insert into public.sequences(id,name) values(${seq},'Fictional follow-up')`;
    await sql`insert into public.sequence_enrollments(id,sequence_id,prospect_id,status,current_step,next_action_at) values(${enrollment},${seq},${p},'active',0,now()-interval '1 day')`;
    await sql`insert into public.outreach_drafts(id,prospect_id,subject,body_text,fingerprint,campaign_id,status,approved_at,approved_by) values(${draft},${p},'Fictional introduction','Fictional approved body',${draft},${c},'approved',now(),'fictional-owner')`;
    const [row]=await service`select public.claim_campaign_outreach() result`; assert.equal(row.result.length,1);
    return active;
  }
  const message=()=>({to:active.email,from:'Fictional <qa@example.invalid>',subject:'Fictional introduction',text:'Fictional approved body'});
  async function stop(kind) {
    if(kind==='bounce') await service`insert into public.suppression_list(email,reason,source) values(${active.email},'hard_bounce','fictional replay')`;
    else await service`insert into public.messages(prospect_id,direction,from_address,classification,subject) values(${active.p},'inbound',${active.email},${kind==='optout'?'unsubscribe':'question'},'Fictional reply')`;
  }
  async function deliver(factory=prototypeFactory(adapterDriver,{role:'service_role'}),fetcher) {
    return deliverMarketingEmail(db,active.draft,null,{
      ...message(),messageType:'prospecting',recipient:active.email,idempotencyKey:'approved-outreach/'+active.draft,apiKey:'fictional-key',
      handoffSessionFactory:factory,fetcher:fetcher|| (async()=>{active.calls++;return Response.json({id:'fictional-'+randomUUID()});}),
    });
  }
  await check('full-schema eligible send reaches fake transport once and records exact history',async()=>{
    await seed();const r=await deliver();assert.equal(r.recorded,true,JSON.stringify(r));assert.equal(active.calls,1);
    await deliver();assert.equal(active.calls,1);
    const [row]=await sql`select count(*)::int n from public.messages where direction='outbound'`;assert.equal(row.n,1);
  });
  for(const kind of ['reply','optout','bounce']) await check(kind+' before reserved handoff blocks fake transport and preserves real stop effects',async()=>{
    await seed();await stop(kind);const r=await deliver();assert.equal(r.recorded,false);assert.equal(active.calls,0);
    if(kind!=='bounce') {
      const [s]=await sql`select status from public.sequence_enrollments where id=${active.enrollment}`;assert.equal(s.status,'stopped_reply');
      const [t]=await sql`select count(*)::int n from public.tasks where source='inbound_reply'`;assert.equal(t.n,1);
    }
    if(kind==='optout') {const [s]=await sql`select count(*)::int n from public.suppression_list`;assert.equal(s.n,1);}
  });
  await check('actual draft evidence trigger still rejects excluded-domain approval',async()=>{
    await seed();await sql`update public.eddie_campaigns set targeting='{"excluded_domains":["example.invalid"]}' where id=${active.c}`;
    await assert.rejects(sql`update public.outreach_drafts set status='approved' where id=${active.draft}`,/excluded/);
  });
  const base=()=>prototypeFactory(adapterDriver,{role:'service_role',deadlineMs:4000,lockMs:1800});
  async function waitForLock(pid) {
    const until=Date.now()+1500;
    while(Date.now()<until) {
      const [r]=await sql`select exists(select 1 from pg_stat_activity where pid=${pid} and wait_event_type='Lock') waiting`;
      if(r.waiting)return;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    throw Error('Expected real database lock wait not observed');
  }
  for(const kind of ['reply','optout','bounce']) {
    await check(kind+' stop transaction first: real driver waits then denies transport',async()=>{
      await phase(kind+':seed',()=>seed());
      const stopDriver=await phase(kind+':construct_stop_driver',()=>driver());
      await phase(kind+':set_stop_role',()=>stopDriver.pool`set role service_role`);
      const blocker=await phase(kind+':reserve_stop_connection',()=>stopDriver.pool.reserve());
      await phase(kind+':begin_stop_transaction',()=>blocker`begin`);
      if(kind==='bounce')await blocker`insert into public.suppression_list(email,reason) values(${active.email},'hard_bounce')`;
      else await blocker`insert into public.messages(prospect_id,direction,from_address,classification,subject) values(${active.p},'inbound',${active.email},${kind==='optout'?'unsubscribe':'question'},'Fictional stop')`;
      let senderPid,ready;const prepared=new Promise(r=>ready=r);
      const factory=prototypeFactory(adapterDriver,{role:'service_role',lockMs:1800,deadlineMs:4000,observe:e=>{if(e.phase==='begin'){senderPid=e.pid;ready();}}});
      const pending=deliver(factory);await Promise.race([prepared,pending.then(r=>{throw Error('Sender ended before lock barrier: '+JSON.stringify(r));})]);await waitForLock(senderPid);assert.equal(active.calls,0);
      await blocker`commit`;blocker.release();const r=await pending;assert.equal(r.recorded,false);assert.equal(active.calls,0);
      return {actual_lock_wait:true,transport_calls:0};
    });
    await check(kind+' handoff first: stop cannot commit until provider invocation',async()=>{
      await seed();const [{pid}]=await service`select pg_backend_pid() pid`;const order=[];let stopPromise;
      const factory=async()=>{const s=await base()();return {...s,authorize:async(...args)=>{
        const d=await s.authorize(...args);stopPromise=stop(kind).then(()=>order.push('stop_committed'));await waitForLock(pid);return d;
      }};};
      const r=await deliver(factory,async()=>{assert.deepEqual(order,[]);order.push('provider_invoked');active.calls++;return Response.json({id:'fictional-ordered-'+randomUUID()});});
      await stopPromise;assert.equal(r.recorded,true,JSON.stringify(r));assert.deepEqual(order,['provider_invoked','stop_committed']);
      await deliver();assert.equal(active.calls,1);return {order,waiting_stop_not_claimed_committed:true};
    });
  }
  await check('two real-driver workers retain at-most-once behavior',async()=>{
    await seed();const responses=await Promise.all([deliver(),deliver()]);assert.equal(responses.filter(r=>r.recorded).length,1);assert.equal(active.calls,1);
  });
  for(const mutation of ["update public.system_config set master_enabled=false","update public.outreach_drafts set approved_at=null where status='sending'","update public.outreach_drafts set body_text='Fictional revision after approval'","update public.prospects set email='different@example.invalid'"])await check('last-moment identity/approval/control edit holds: '+mutation.split(' set ')[1].split('=')[0],async()=>{
    await seed();const factory=async()=>{const s=await base()();return {...s,authorize:async(...args)=>{await sql.unsafe(mutation);return s.authorize(...args);}};};
    assert.equal((await deliver(factory)).recorded,false);assert.equal(active.calls,0);
  });
  await check('driver socket loss before invocation causes uncertainty and no resend',async()=>{
    await seed();const damaged=await driver();const factory=async()=>{const s=await prototypeFactory(damaged,{role:'service_role'})();return {...s,authorize:async(...a)=>{const d=await s.authorize(...a);damaged.breakConnections();return d;}};};
    assert.equal((await deliver(factory)).recorded,false);assert.equal(active.calls,0);await deliver();assert.equal(active.calls,0);
  });
  await check('driver loss during fake transport aborts and remains held',async()=>{
    await seed();const damaged=await driver();let aborted=false;
    const r=await deliver(prototypeFactory(damaged,{role:'service_role'}),async(_url,init)=>{
      active.calls++;damaged.breakConnections();
      await new Promise((_,reject)=>{const fail=()=>{aborted=true;reject(Error('Fictional connection loss'));};if(init.signal.aborted)fail();else init.signal.addEventListener('abort',fail,{once:true});});
    });
    assert.equal(r.recorded,false);assert.ok(aborted);await deliver();assert.equal(active.calls,1);
  });
  await check('whole-handoff deadline aborts a stalled fake receipt without resend',async()=>{
    await seed();const timed=await driver();await timed.pool`select 1`;const r=await deliver(prototypeFactory(timed,{role:'service_role',deadlineMs:600}),async(_url,init)=>{
      active.calls++;return new Response(new ReadableStream({start(c){init.signal.addEventListener('abort',()=>c.error(Error('Fictional stalled receipt')),{once:true});}}));
    });assert.equal(r.recorded,false);await deliver();assert.equal(active.calls,1);
  });
  await check('oversized fake receipt holds and never retries',async()=>{
    await seed();const r=await deliver(base(),async()=>{active.calls++;return new Response(new Uint8Array(65537));});
    assert.equal(r.recorded,false);await deliver();assert.equal(active.calls,1);
  });
  await check('reserved connection queue is bounded and recovers after release',async()=>{
    const limited=await driver();const held=await limited.pool.reserve();await assert.rejects(limited.pool.reserve().signal(AbortSignal.timeout(200)));held.release();assert.equal((await limited.pool`select 1 n`)[0].n,1);
  });
  await check('real database deadlock victim is surfaced and both sessions roll back',async()=>{
    const first=await driver(),second=await driver();
    const a=await first.pool.reserve(),b=await second.pool.reserve();
    try {
      await a`begin`;await b`begin`;await a`select pg_advisory_xact_lock(810001)`;await b`select pg_advisory_xact_lock(810002)`;
      const results=await Promise.allSettled([a`select pg_advisory_xact_lock(810002)`,b`select pg_advisory_xact_lock(810001)`]);
      assert.ok(results.some(r=>r.status==='rejected'&&r.reason.code==='40P01'));
      await a`rollback`;await b`rollback`;
    } finally {a.release();b.release();}
  });
  for(const kind of ['message_update','suppression_update'])await check(kind+' reaches the same stop check with normalized identity',async()=>{
    await seed();
    if(kind==='message_update') {
      const [r]=await service`insert into public.messages(direction,from_address,prospect_id) values('outbound','fictional@example.invalid',${active.p}) returning id`;
      await service`update public.messages set direction='inbound',from_address=${active.email.toUpperCase()} where id=${r.id}`;
    } else {
      const [r]=await service`insert into public.suppression_list(email,reason) values('old@example.invalid','manual') returning id`;
      await service`update public.suppression_list set email=${active.email.toUpperCase()} where id=${r.id}`;
    }
    assert.equal((await deliver()).recorded,false);assert.equal(active.calls,0);
  });
  await check('local restricted login cannot inherit service role or read the invoker classification dependencies',async()=>{
    const credential=randomUUID();await sql.unsafe("create role eddy_handoff_local login noinherit nosuperuser nobypassrls password '"+credential+"'");
    await sql`grant usage on schema public to eddy_handoff_local`;
    await sql`grant select on public.production_record_classification_status to eddy_handoff_local`;
    const restricted=await driver({username:'eddy_handoff_local',password:credential});
    await assert.rejects(restricted.pool`set role service_role`,/permission/);
    await assert.rejects(restricted.pool`select classification from public.production_record_classification_status`,/permission/);
    await assert.rejects(restricted.pool`select public.lock_marketing_email_handoff(null,null,'{}')`,/permission/);
    const [r]=await sql`select rolbypassrls,rolsuper from pg_roles where rolname='eddy_handoff_local'`;assert.equal(r.rolbypassrls,false);assert.equal(r.rolsuper,false);
    return {least_privilege_gap_exposed:true,no_broad_grants_added:true};
  });
  await check('bad database credentials fail before authorization',async()=>{
    const bad=await driver({username:'eddy_handoff_local',password:'fictional-wrong-password'});await assert.rejects(bad.pool`select 1`,e=>e.code==='28P01');
  });
  for(const role of ['anon','authenticated'])await check(role+' remains denied on protected evidence and handoff',async()=>{
    const c=await sql.reserve();try{await c.unsafe('set role '+role);await assert.rejects(c`select * from public.marketing_email_handoff_claims`,/permission/);await assert.rejects(c`select public.lock_marketing_email_handoff(null,null,'{}')`,/permission/);}finally{await c`reset role`;c.release();}
  });
  await check('no gameplay dependency rows were created; final fixture controls off',async()=>{
    assert.equal((await sql`select count(*)::int n from public.events`)[0].n,0);
    await sql`update public.system_config set master_enabled=false,prospecting_enabled=false,outbound_mode='off'`;
    const [r]=await sql`select master_enabled,prospecting_enabled,outbound_mode from public.system_config`;assert.equal(r.master_enabled,false);assert.equal(r.prospecting_enabled,false);assert.equal(r.outbound_mode,'off');
  });
  if(postTransition)await check('post-transition net permissions and empty queues remain intact after all broker scenarios',()=>netFixture.verify([]));
  result.status = 'passed';
} catch (e) {
  result.status = 'failed'; result.failure = owned ? owned.cluster.scrub(e.message) : e.message;
  result.database_error = {code:e.code,position:e.position,where:e.where};
  result.failure_stack=owned?owned.cluster.scrub(e.stack):String(e.stack);
  if(e.stderr)result.infrastructure_stderr=owned?owned.cluster.scrub(e.stderr):'Local infrastructure error';
  if(owned&&e.stderr)await owned.cluster.diagnostic();
  if(e.position) {const fixture=await readFile(new URL('./schema-replay.sql',import.meta.url),'utf8');result.schema_error_excerpt=fixture.slice(Math.max(0,Number(e.position)-160),Number(e.position)+160);}
  process.exitCode = 1;
} finally {
  for (const d of drivers) { try { await d.close(); } catch { result.driver_cleanup_failure = true; } }
  if (owned) { result.cleanup = await owned.close(); if (!result.cleanup) { result.status = 'blocked'; process.exitCode = 1; } }
  result.finished = new Date().toISOString(); await save();
}
void withCoordinatedHandoff;
