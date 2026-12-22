import {preparePostTransitionNet} from '../pg-net-permission-review/post-transition-fixture.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { openOwnedCluster } from '../qa-owned-postgres/owned-cluster.mjs';
import { ownedDriver } from '../handoff-adapter-prototype/owned-driver.mjs';
import { restrictedFactory as prototypeFactory } from './adapter.mjs';
import { withCoordinatedHandoff } from '../../supabase/functions/_shared/marketing-handoff.ts';
import { deliverMarketingEmail } from '../../supabase/functions/_shared/marketing-delivery.ts';
import { startupStep } from '../handoff-adapter-prototype/startup-diagnostics.mjs';
const out = process.argv[2];
const postTransition=process.argv[3]==='--post-transition';
if(process.argv.length>4||(process.argv[3]&&!postTransition))throw Error('Unknown local test mode');
let netFixture;
if (!out) throw Error('A new local evidence path is required');
try { await readFile(out); throw Error('Existing evidence refused'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
globalThis.fetch = () => { throw Error('Real provider activity forbidden'); };
const result = { status: 'running', checks: [], provider_calls: 0, fixtures: 'fictional only', started: new Date().toISOString() };
result.source_hashes={};
for(const name of ['verify.mjs','adapter.mjs','permissions.sql','../handoff-adapter-prototype/owned-driver.mjs','../handoff-adapter-prototype/startup-diagnostics.mjs','../handoff-adapter-prototype/schema-replay.sql','../handoff-adapter-prototype/package-lock.json'])result.source_hashes[name]=createHash('sha256').update(await readFile(new URL('./'+name,import.meta.url))).digest('hex');
const save = () => writeFile(out, JSON.stringify(result, null, 2)+'\n');
let owned, adminDriver, serviceDriver, adapterDriver;
const credential=randomUUID();
async function restrictedDriver() {return driver({username:'eddy_handoff_login',password:credential});}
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
  const fixture = await readFile(new URL('../handoff-adapter-prototype/schema-replay.sql', import.meta.url), 'utf8');
  result.schema_sha256 = createHash('sha256').update(fixture).digest('hex');
  await check('captured tables, constraints, generated columns, views and existing triggers install locally', async () => {
    await sql.unsafe(fixture);
    const [r] = await sql`select count(*)::int count from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth') and c.relkind='r'`;
    assert.equal(r.count, 35);
  });
  const handoff = await readFile(new URL('../stop-before-send/review-artifact/prepare_marketing_email_handoff.sql', import.meta.url), 'utf8');
  await sql.unsafe(handoff);
  serviceDriver = await driver();
  await serviceDriver.pool`set role service_role`;

  for (const [file, name] of [['20261121194833_restore_gmail_reply_controls.sql','public.reserve_email_send'],['20260718145314_autonomous_crm_foundation.sql','public.record_email_send_result']]) {
    const text = await readFile(new URL('../../supabase/migrations/'+file, import.meta.url),'utf8');
    const match = text.match(new RegExp('create (?:or replace )?function '+name.replaceAll('.','\\.')+'\\([\\s\\S]*?as\\s+(\\$[a-z_]*\\$)[\\s\\S]*?\\1;?','i'));
    assert.ok(match); await sql.unsafe(match[0].replace(/;?$/, ';'));
    await sql.unsafe('revoke all on function '+name+(name.includes('reserve')?'(text,text)':'(text,boolean)')+' from public,anon,authenticated;grant execute on function '+name+(name.includes('reserve')?'(text,text)':'(text,boolean)')+' to service_role;');
  }
  const catalogSnapshot=async()=>({
    functions:await sql`select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args,pg_get_functiondef(p.oid) definition,pg_get_userbyid(p.proowner) owner,coalesce(p.proacl,acldefault('f',p.proowner))::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','automation') order by 1,2,3`,
    relations:await sql`select n.nspname,c.relname,c.relkind,c.relrowsecurity,pg_get_userbyid(c.relowner) owner,coalesce(c.relacl,acldefault('r',c.relowner))::text acl,c.reloptions::text options from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth') order by 1,2`,
    policies:await sql`select * from pg_policies where schemaname in ('public','auth') order by schemaname,tablename,policyname`,
  });
  const originalCatalog=await catalogSnapshot();
  const permissionSql=(await readFile(new URL('./permissions.sql',import.meta.url),'utf8')).replaceAll('__OWNED_DATABASE__',owned.database);
  assert.match(owned.database,/^eddy_evidence_p2a_[0-9]+_[0-9]+$/);
  await check('new role/broker package installs atomically only in owned fictional database',async()=>{
    await sql.unsafe(permissionSql);
    // Password lives only in memory and parameterized DB call; never evidence.
    await sql.unsafe("alter role eddy_handoff_login password '"+credential+"'");
    result.catalog_before=originalCatalog;result.catalog_after=await catalogSnapshot();
  });
  adapterDriver=await restrictedDriver();
  await check('reserved restricted transaction retains identity without SET ROLE or owner fallback',async()=>{
    const s=await prototypeFactory(adapterDriver)();await s.begin();await s.rollback();await s.close();
    const [r]=await adapterDriver.pool`select session_user usr,current_user effective,current_database() db`;
    assert.equal(r.usr,'eddy_handoff_login');assert.equal(r.effective,r.usr);assert.equal(r.db,owned.database);
    assert.throws(()=>prototypeFactory(adminDriver),/Restricted database login/);
  });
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
    const tables=(await readFile(new URL('../handoff-adapter-prototype/schema-metadata.json',import.meta.url),'utf8'));
    const captured=JSON.parse(tables).schema.tables;
    await sql.unsafe('truncate '+captured.map(t=>'"'+t.schema+'"."'+t.relname+'"').concat('public.escalation_rules','public.marketing_email_handoff_claims','eddy_handoff_private.transaction_bindings').join(',')+' restart identity cascade');
    const p=randomUUID(),c=randomUUID(),draft=randomUUID(),seq=randomUUID(),enrollment=randomUUID();
    active={p,c,draft,seq,enrollment,email:'fictional-'+p+'@example.invalid',calls:0};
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
  async function deliver(factory=prototypeFactory(adapterDriver,{}),fetcher) {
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
  const base=()=>prototypeFactory(adapterDriver,{deadlineMs:4000,lockMs:1800});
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
      const factory=prototypeFactory(adapterDriver,{lockMs:1800,deadlineMs:4000,observe:e=>{if(e.phase==='begin'){senderPid=e.pid;ready();}}});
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
    await seed();const damaged=await restrictedDriver();const factory=async()=>{const s=await prototypeFactory(damaged,{})();return {...s,authorize:async(...a)=>{const d=await s.authorize(...a);damaged.breakConnections();return d;}};};
    assert.equal((await deliver(factory)).recorded,false);assert.equal(active.calls,0);await deliver();assert.equal(active.calls,0);
  });
  await check('driver loss during fake transport aborts and remains held',async()=>{
    await seed();const damaged=await restrictedDriver();let aborted=false;
    const r=await deliver(prototypeFactory(damaged,{}),async(_url,init)=>{
      active.calls++;damaged.breakConnections();
      await new Promise((_,reject)=>{const fail=()=>{aborted=true;reject(Error('Fictional connection loss'));};if(init.signal.aborted)fail();else init.signal.addEventListener('abort',fail,{once:true});});
    });
    assert.equal(r.recorded,false);assert.ok(aborted);await deliver();assert.equal(active.calls,1);
  });
  await check('whole-handoff deadline aborts a stalled fake receipt without resend',async()=>{
    await seed();const timed=await restrictedDriver();await timed.pool`select 1`;const r=await deliver(prototypeFactory(timed,{deadlineMs:600}),async(_url,init)=>{
      active.calls++;return new Response(new ReadableStream({start(c){init.signal.addEventListener('abort',()=>c.error(Error('Fictional stalled receipt')),{once:true});}}));
    });assert.equal(r.recorded,false);await deliver();assert.equal(active.calls,1);
  });
  await check('oversized fake receipt holds and never retries',async()=>{
    await seed();const r=await deliver(base(),async()=>{active.calls++;return new Response(new Uint8Array(65537));});
    assert.equal(r.recorded,false);await deliver();assert.equal(active.calls,1);
  });
  await check('reserved connection queue is bounded and recovers after release',async()=>{
    const limited=await restrictedDriver();const held=await limited.pool.reserve();await assert.rejects(limited.pool.reserve().signal(AbortSignal.timeout(200)));held.release();assert.equal((await limited.pool`select 1 n`)[0].n,1);
  });
  await check('real database deadlock victim is surfaced and both sessions roll back',async()=>{
    const first=await restrictedDriver(),second=await restrictedDriver();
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
    await sql`revoke select on public.production_record_classification_status from eddy_handoff_local`;
    return {least_privilege_gap_exposed:true,no_broad_grants_added:true};
  });
  await check('bad database credentials fail before authorization',async()=>{
    const bad=await driver({username:'eddy_handoff_local',password:'fictional-wrong-password'});await assert.rejects(bad.pool`select 1`,e=>e.code==='28P01');
  });
  for(const role of ['anon','authenticated'])await check(role+' remains denied on protected evidence and handoff',async()=>{
    const c=await sql.reserve();try{await c.unsafe('set role '+role);await assert.rejects(c`select * from public.marketing_email_handoff_claims`,/permission/);await assert.rejects(c`select public.lock_marketing_email_handoff(null,null,'{}')`,/permission/);}finally{await c`reset role`;c.release();}
  });
  // New permission/security scenarios; all queries target this fictional DB only.
  async function prepared() {
    await seed();
    const [a]=await service`select public.begin_marketing_email_attempt(${'approved-outreach/'+active.draft},'prospecting',${active.draft}::uuid,null,${message()}::jsonb) result`;
    const [h]=await service`select public.prepare_marketing_email_handoff(${a.result.attempt_id}::uuid,${message()}::jsonb) result`;
    assert.equal(h.result.allowed,true,JSON.stringify(h.result));
    return {id:a.result.attempt_id,token:h.result.handoff_token};
  }
  const openSession=async()=>{const s=await prototypeFactory(adapterDriver)();await s.begin();return s;};
  async function allRows() {
    const rows={};const tables=JSON.parse(await readFile(new URL('../handoff-adapter-prototype/schema-metadata.json',import.meta.url),'utf8')).schema.tables;
    for(const t of tables)rows[t.schema+'.'+t.relname]=await sql.unsafe('select to_jsonb(t) row from "'+t.schema+'"."'+t.relname+'" t order by to_jsonb(t)::text');
    return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  }
  await check('existing definitions, owners, table grants and prior policies preserved; exact additions enumerated',async()=>{
    const now=await catalogSnapshot();
    for(const f of originalCatalog.functions) {
      const n=now.functions.find(x=>x.nspname===f.nspname&&x.proname===f.proname&&x.args===f.args);assert.ok(n);
      assert.equal(n.definition,f.definition);assert.equal(n.owner,f.owner);
      if(['lock_marketing_email_handoff','marketing_handoff_stop_reason'].includes(f.proname)){const a=n.acl.slice(1,-1).split(',').sort();assert.deepEqual(a.filter(x=>x.startsWith('eddy_handoff_executor=')),['eddy_handoff_executor=X/eddy_p2a_installer']);assert.deepEqual(a.filter(x=>!x.startsWith('eddy_handoff_executor=')),f.acl.slice(1,-1).split(',').sort());}else assert.equal(n.acl,f.acl);
    }
    const addedReadTables=new Set(['marketing_email_attempts','outreach_drafts','prospects','system_config','marketing_email_handoff_claims','latest_production_record_classifications','production_record_classification_status']);
    const entries=acl=>acl===null?null:acl.slice(1,-1).split(',').sort();
    for(const r of now.relations){const old=originalCatalog.relations.find(x=>x.nspname===r.nspname&&x.relname===r.relname);assert.ok(old);
      assert.deepEqual({...r,acl:null},{...old,acl:null});
      if(addedReadTables.has(r.relname)) {const added=entries(r.acl).filter(x=>x.startsWith('eddy_handoff_executor='));assert.deepEqual(added,['eddy_handoff_executor=r/eddy_p2a_installer']);assert.deepEqual(entries(r.acl).filter(x=>!x.startsWith('eddy_handoff_executor=')),entries(old.acl));}
      else assert.equal(r.acl,old.acl);
    }
    for(const p of originalCatalog.policies)assert.ok(now.policies.some(x=>JSON.stringify(x)===JSON.stringify(p)));
    const newPolicies=now.policies.filter(p=>!originalCatalog.policies.some(x=>JSON.stringify(x)===JSON.stringify(p)));
    assert.equal(newPolicies.length,16);assert.ok(newPolicies.every(p=>p.roles.length===1&&p.roles[0]==='eddy_handoff_executor'));
    // Existing table-level grants unchanged; only column ACLs and two function EXECUTE grants added.
    result.column_grants=await sql`select table_name,column_name,privilege_type from information_schema.column_privileges where grantee='eddy_handoff_executor' order by 1,2,3`;
    result.executor_policies=newPolicies;
  });
  await check('effective login privileges deny all protected tables and private binding table',async()=>{
    await seed();const before=await allRows();
    for(const table of ['prospects','outreach_drafts','marketing_email_attempts','marketing_email_handoff_claims','messages','tasks','system_config','leads','bookings','clients','deals','production_record_classifications','suppression_list','sequence_enrollments']) {
      for(const command of ['select * from public.'+table,'delete from public.'+table,'truncate public.'+table])await assert.rejects(adapterDriver.pool.unsafe(command),e=>e.code==='42501');
    }
    await assert.rejects(adapterDriver.pool`select * from eddy_handoff_private.transaction_bindings`,e=>e.code==='42501');
    await assert.rejects(adapterDriver.pool`update public.outreach_drafts set approved_by='forged'`,e=>e.code==='42501');
    await assert.rejects(adapterDriver.pool`insert into public.messages(direction) values('outbound')`,e=>e.code==='42501');
    assert.equal(await allRows(),before);
  });
  await check('no role escalation, session impersonation, function replacement, claim minting or receipt settlement',async()=>{
    await seed();const before=await allRows();
    for(const role of ['service_role','eddy_handoff_executor','postgres','eddy_p2a_installer'])await assert.rejects(adapterDriver.pool.unsafe('set role '+role),e=>e.code==='42501');
    await assert.rejects(adapterDriver.pool`set session authorization eddy_p2a_installer`,e=>e.code==='42501');
    await assert.rejects(adapterDriver.pool`alter role eddy_handoff_login superuser`,e=>e.code==='42501');
    await assert.rejects(adapterDriver.pool`alter function eddy_handoff_private.authorize(uuid,uuid,jsonb) owner to eddy_handoff_login`,e=>e.code==='42501');
    for(const q of ["select public.prepare_marketing_email_handoff(null,'{}')","select public.lock_marketing_email_handoff(null,null,'{}')","select public.marketing_handoff_stop_reason(null,'{}')","select public.settle_marketing_email_attempt(null,null,null,false,'forged')","select public.finalize_marketing_email_attempt(null)","select public.claim_campaign_outreach()","create function eddy_handoff_private.authorize(text) returns bool language sql as 'select true'"])await assert.rejects(adapterDriver.pool.unsafe(q),e=>e.code==='42501');
    assert.equal(await allRows(),before);
  });
  await check('roles have no memberships, bypass or ownership of protected objects; only two private entrypoints',async()=>{
    const roles=await sql`select rolname,rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication from pg_roles where rolname in ('eddy_handoff_login','eddy_handoff_executor') order by rolname`;
    assert.equal(roles.length,2);for(const r of roles){assert.equal(r.rolsuper,false);assert.equal(r.rolbypassrls,false);assert.equal(r.rolcreaterole,false);assert.equal(r.rolcreatedb,false);assert.equal(r.rolreplication,false);assert.equal(r.rolcanlogin,r.rolname==='eddy_handoff_login');}
    assert.equal((await sql`select count(*)::int n from pg_auth_members where member in (select oid from pg_roles where rolname in ('eddy_handoff_login','eddy_handoff_executor'))`)[0].n,0);
    assert.equal((await sql`select count(*)::int n from pg_class where relowner in (select oid from pg_roles where rolname in ('eddy_handoff_login','eddy_handoff_executor'))`)[0].n,0);
    const functions=await sql`select p.proname,p.prosecdef,p.proconfig,p.pronargdefaults,pg_get_userbyid(p.proowner) owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='eddy_handoff_private' order by p.proname`;
    assert.equal(functions.length,2);for(const f of functions){assert.equal(f.prosecdef,true);assert.equal(f.owner,'eddy_handoff_executor');assert.equal(f.pronargdefaults,0);assert.ok(f.proconfig.includes('search_path=pg_catalog, pg_temp'));}
    result.roles=roles;result.broker_functions=functions;
    result.new_role_memberships=await sql`select parent.rolname parent,member.rolname member,m.admin_option,m.inherit_option,m.set_option from pg_auth_members m join pg_roles parent on parent.oid=m.roleid join pg_roles member on member.oid=m.member where parent.rolname in ('eddy_handoff_login','eddy_handoff_executor') order by 1,2`;
    assert.ok(result.new_role_memberships.every(m=>m.member==='eddy_p2a_installer'&&m.set_option===false&&m.inherit_option===false));
    result.effective_application_functions=await sql`select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args,p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','automation','eddy_handoff_private') and has_schema_privilege('eddy_handoff_login',n.oid,'USAGE') and has_function_privilege('eddy_handoff_login',p.oid,'EXECUTE') order by 1,2,3`;
    assert.ok(result.effective_application_functions.filter(f=>f.prosecdef).every(f=>f.nspname==='eddy_handoff_private'));
    const privs=await sql`select c.relname,has_table_privilege('eddy_handoff_login',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') access from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth','eddy_handoff_private') and c.relkind='r'`;
    assert.ok(privs.every(r=>r.access===false));
  });
  for(const flaw of ['wrong_token','missing_token','wrong_attempt','changed_payload','changed_sender'])await check('broker conservatively holds '+flaw+' without source changes',async()=>{
    const a=await prepared();const before=await allRows();const s=await openSession();
    try{const r=await s.authorize(flaw==='wrong_attempt'?randomUUID():a.id,flaw==='missing_token'?null:flaw==='wrong_token'?randomUUID():a.token,flaw==='changed_payload'?{...message(),text:'forged wording'}:flaw==='changed_sender'?{...message(),from:'forged@example.invalid'}:message());assert.equal(r.allowed,false);await s.rollback();}finally{await s.close();}
    assert.equal(await allRows(),before);assert.equal(active.calls,0);
  });
  await check('authorization binds exact campaign, prospect and source draft; unrelated rows stay private',async()=>{
    for(const mutation of ["update public.outreach_drafts set prospect_id=gen_random_uuid()", "update public.system_config set active_sales_campaign_id=null", "update public.outreach_drafts set status='draft'"]) {
      const a=await prepared();
      if(mutation.includes('gen_random_uuid')) {const other=randomUUID();await sql`insert into public.prospects(id,email) values(${other},'other@example.invalid')`;await sql`update public.outreach_drafts set prospect_id=${other}`;}
      else await sql.unsafe(mutation);
      const s=await openSession();try{assert.equal((await s.authorize(a.id,a.token,message())).allowed,false);await s.rollback();}finally{await s.close();}
    }
  });
  await check('malformed broker payload holds; wrong expected database fails before authorization',async()=>{
    const a=await prepared();
    const [r]=await adapterDriver.pool`select eddy_handoff_private.authorize(${a.id}::uuid,${a.token}::uuid,'[]'::jsonb) decision`;assert.equal(r.decision.allowed,false);assert.equal(r.decision.no_handoff,false);
    const s=await prototypeFactory({...adapterDriver,database:'wrong_owned_database'})();try{await assert.rejects(s.begin(),/Owned identity mismatch/);await s.rollback();}finally{await s.close();}
    assert.equal(active.calls,0);
  });
  await check('transaction proof denies before authorize, other connection and after commit even with same advisory lock',async()=>{
    const a=await prepared();
    const c0=await adapterDriver.pool.reserve();try{await c0`begin`;const [{pid,tx}]=await c0`select pg_backend_pid() pid,pg_current_xact_id()::text tx`;assert.equal((await c0`select eddy_handoff_private.verify_transaction(${a.id}::uuid,${a.token}::uuid,${pid},${tx}::xid8) verified`)[0].verified,false);await c0`rollback`;}finally{c0.release();}
    const s=await openSession();assert.equal(await s.verifyIdentity(),false);
    const authorized=await s.authorize(a.id,a.token,message());assert.equal(authorized.allowed,true);assert.deepEqual(Object.keys(authorized).sort(),['allowed','backend_id','transaction_id']);assert.equal(await s.verifyIdentity(),true);
    const other=await restrictedDriver();const otherConnection=await other.pool.reserve();try{await otherConnection`begin`;const [{pid,tx}]=await otherConnection`select pg_backend_pid() pid,pg_current_xact_id()::text tx`;
      assert.equal((await otherConnection`select eddy_handoff_private.verify_transaction(${a.id}::uuid,${a.token}::uuid,${pid},${tx}::xid8) verified`)[0].verified,false);await otherConnection`rollback`;
    }finally{otherConnection.release();}
    await s.commit();await s.close();
    const c=await adapterDriver.pool.reserve();try{await c`begin`;const [{pid,tx}]=await c`select pg_backend_pid() pid,pg_current_xact_id()::text tx`;await c`select pg_advisory_xact_lock(hashtextextended(${'marketing-recipient:'+active.email},0))`;
      assert.equal((await c`select eddy_handoff_private.verify_transaction(${a.id}::uuid,${a.token}::uuid,${pid},${tx}::xid8) verified`)[0].verified,false);
      assert.equal((await c`select eddy_handoff_private.authorize(${a.id}::uuid,${a.token}::uuid,${message()}::jsonb) decision`)[0].decision.allowed,false);await c`rollback`;
    }finally{c.release();}
  });
  await check('wrong session principal and caller-controlled JWT/GUC cannot impersonate restricted login',async()=>{
    const a=await prepared();await owned.cluster.sql('grant usage on schema eddy_handoff_private to service_role;grant execute on function eddy_handoff_private.authorize(uuid,uuid,jsonb) to service_role',{database:owned.database,admin:true});
    try{await service`select set_config('request.jwt.claim.role','eddy_handoff_login',false)`;await assert.rejects(service`select eddy_handoff_private.authorize(${a.id}::uuid,${a.token}::uuid,${message()}::jsonb)`,e=>e.code==='42501');}
    finally{await owned.cluster.sql('revoke execute on function eddy_handoff_private.authorize(uuid,uuid,jsonb) from service_role;revoke usage on schema eddy_handoff_private from service_role',{database:owned.database,admin:true});}
    const s=await openSession();try{assert.equal((await s.authorize(a.id,a.token,message())).allowed,true);await s.rollback();}finally{await s.close();}
  });
  await check('temporary shadow objects and caller search_path do not redirect broker decisions',async()=>{
    const a=await prepared();const c=await adapterDriver.pool.reserve();try{
      await c`create temporary table marketing_email_attempts(id uuid,message jsonb)`;
      await c`create temporary table marketing_email_handoff_claims(attempt_id uuid,token uuid,state text)`;
      await c`set search_path=pg_temp,public,eddy_handoff_private`;
      await c`begin`;assert.equal((await c`select eddy_handoff_private.authorize(${a.id}::uuid,${a.token}::uuid,${message()}::jsonb) decision`)[0].decision.allowed,true);
      await c`rollback`;await c`reset search_path`;
      await c`drop table pg_temp.marketing_email_attempts,pg_temp.marketing_email_handoff_claims`;
    }finally{c.release();}
  });
  await check('executor RLS is required; denied RLS yields uncertainty without fallback or data modification',async()=>{
    const a=await prepared();await sql`alter policy handoff_executor_read on public.marketing_email_attempts using(false)`;
    try{const s=await openSession();try{const r=await s.authorize(a.id,a.token,message());assert.equal(r.allowed,false);assert.equal(r.no_handoff,false);await s.rollback();}finally{await s.close();}}
    finally{await sql`alter policy handoff_executor_read on public.marketing_email_attempts using(true)`;}
    const s=await openSession();try{assert.equal((await s.authorize(a.id,a.token,message())).allowed,true);await s.rollback();}finally{await s.close();}
  });
  for(const role of ['anon','authenticated'])await check(role+' cannot access private brokers or transaction bindings',async()=>{
    const c=await sql.reserve();try{await c.unsafe('set role '+role);for(const q of ["select * from eddy_handoff_private.transaction_bindings","select eddy_handoff_private.authorize(null,null,'{}')","select eddy_handoff_private.verify_transaction(null,null,null,null)"])await assert.rejects(c.unsafe(q),e=>e.code==='42501');}finally{await c`reset role`;c.release();}
  });
  await check('no gameplay dependency rows were created; final fixture controls off',async()=>{
    assert.equal((await sql`select count(*)::int n from public.events`)[0].n,0);
    await sql`update public.system_config set master_enabled=false,prospecting_enabled=false,outbound_mode='off'`;
    const [r]=await sql`select master_enabled,prospecting_enabled,outbound_mode from public.system_config`;assert.equal(r.master_enabled,false);assert.equal(r.prospecting_enabled,false);assert.equal(r.outbound_mode,'off');
  });
  assert.deepEqual(await catalogSnapshot(),result.catalog_after);
  if(postTransition)await check('post-transition net permissions and empty queues remain intact after all broker scenarios',()=>netFixture.verify(['eddy_handoff_login','eddy_handoff_executor']));
  result.status = 'passed';
} catch (e) {
  result.status = 'failed'; result.failure = owned ? owned.cluster.scrub(e.message) : e.message;
  result.database_error = {code:e.code,position:e.position,where:e.where};
  result.failure_stack=owned?owned.cluster.scrub(e.stack):String(e.stack);
  if(e.stderr)result.infrastructure_stderr=owned?owned.cluster.scrub(e.stderr):'Local infrastructure error';
  if(owned&&e.stderr)await owned.cluster.diagnostic();
  if(e.position) {const fixture=await readFile(new URL('../handoff-adapter-prototype/schema-replay.sql',import.meta.url),'utf8');result.schema_error_excerpt=fixture.slice(Math.max(0,Number(e.position)-160),Number(e.position)+160);}
  process.exitCode = 1;
} finally {
  for (const d of drivers) { try { await d.close(); } catch { result.driver_cleanup_failure = true; } }
  if (owned) { result.cleanup = await owned.close(); if (!result.cleanup) { result.status = 'blocked'; process.exitCode = 1; } }
  result.finished = new Date().toISOString(); await save();
}
void withCoordinatedHandoff;
