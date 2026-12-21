/** Independent fictional PG17 only; no hosted client or email transport. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {openOwnedCluster} from '../qa-owned-postgres/owned-cluster.mjs';
import {render,snapshotSQL,desiredSnapshot} from '../g1-production-package/package.mjs';
const [flag,path]=process.argv.slice(2);if(flag!=='--fictional'||!path)throw Error('Explicit fictional mode/new evidence required');
try{await readFile(path);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
const receipt=JSON.parse(await readFile(new URL('../../docs/tracking/evidence/eddy-50-prospect-safeguards/HOOK_READ_ONLY_RECEIPT.json',import.meta.url),'utf8')),hook=receipt.rows[0];
assert.equal(hook.body_digest,'13ad6c2de901981ef320c4c3fd688d80');assert.equal(createHash('md5').update(hook.body).digest('hex'),hook.body_digest);assert.equal(hook.security_definer,false);
assert.doesNotMatch(hook.body,/^\s*(INSERT|UPDATE|DELETE|TRUNCATE|EXECUTE|PERFORM|CALL|ALTER|CREATE|DROP|GRANT|REVOKE)\b/im);
const tags=hook.body.match(/cmd\.command_tag IN \(([\s\S]*?)\)/)?.[1];assert.ok(tags);assert.doesNotMatch(tags,/'REVOKE'|'GRANT'/);assert.match(hook.body,/NOTIFY pgrst, 'reload schema'/);
const result={status:'running',checks:[],hook_body_sha256:createHash('sha256').update(hook.body).digest('hex'),scope:'Owned fictional PG17; installed hook source read-only; representative email SQL contracts, not hosted adapter proof'};let owned;
const save=()=>writeFile(path,JSON.stringify(result,null,2)+'\n');
const check=async(name,fn)=>{await owned.verify();try{await fn();result.checks.push({name,status:'passed'});}catch(e){result.checks.push({name,status:'failed',error:owned.cluster.scrub(e.stderr||e.message)});throw e;}finally{await save();}};
try{
 owned=await openOwnedCluster({container:'supabase_db_teamtastic-r1-qa-p5z9cjbi',onEvidence:e=>result.lifecycle=e});await owned.createDatabase();
 await owned.installer(await readFile(new URL('../g1-leads-truncate/fixture.sql',import.meta.url),'utf8'));
 const run=sql=>owned.installer(sql),hash=()=>run("select md5(jsonb_agg(to_jsonb(l)order by id)::text)from public.leads l");const initialRows=await hash();
 await owned.cluster.sql('create schema extensions;create function extensions.pgrst_ddl_watch() returns event_trigger language plpgsql as '+"'"+hook.body.replaceAll("'","''")+"';create event trigger pgrst_ddl_watch on ddl_command_end execute function extensions.pgrst_ddl_watch();",{database:owned.database,admin:true});
 const before=JSON.parse(await run('set search_path=pg_catalog;'+snapshotSQL)).snapshot;
 await check('G1 exact installed hook source executes ordinary local DDL without provider/business calls',async()=>{await run('create table public.g1_hook_probe(id integer);drop table public.g1_hook_probe;');assert.equal(await hash(),initialRows);});
 await check('G1 narrow revoke succeeds with installed hook enabled and only expected target metadata changes',async()=>{await run(render(before));assert.deepEqual(JSON.parse(await run('set search_path=pg_catalog;'+snapshotSQL)).snapshot,desiredSnapshot(before));assert.equal(await hash(),initialRows);});
 await check('G1 hook source and enablement remain identical after the local revoke',async()=>{assert.equal(await run("select md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='extensions' and p.proname='pgrst_ddl_watch'"),hook.body_digest);assert.equal(await run("select evtenabled from pg_event_trigger where evtname='pgrst_ddl_watch'"),'O');});
 await run("create table public.resend_webhook_events(svix_id text primary key,raw_payload jsonb not null);create table public.suppression_list(email text not null,email_normalized text generated always as(lower(btrim(email)))stored unique,reason text not null);create table public.messages(id integer primary key,status text);alter table public.resend_webhook_events enable row level security;alter table public.suppression_list enable row level security;alter table public.messages enable row level security;grant select,insert on public.resend_webhook_events to service_role;grant select,insert,update on public.suppression_list,public.messages to service_role;");
 const service=sql=>run('set role service_role;'+sql);
 await check('Bounce receipt remains unique after duplicate delivery',async()=>{await service("insert into public.resend_webhook_events values('fictional-receipt','{\"type\":\"email.bounced\"}');");let error;try{await service("insert into public.resend_webhook_events values('fictional-receipt','{}');");}catch(e){error=e;}assert.match(error?.stderr||'',/23505/);assert.equal(await run('select count(*)from public.resend_webhook_events'),'1');});
 await check('Failed suppression transaction leaves source receipt intact for recovery',async()=>{let error;try{await service("begin;insert into public.suppression_list(email,reason)values('fictional@example.invalid','hard_bounce');select 1/0;commit;");}catch(e){error=e;}assert.match(error?.stderr||'',/22012/);assert.equal(await run('select count(*)from public.resend_webhook_events'),'1');assert.equal(await run('select count(*)from public.suppression_list'),'0');});
 const suppress="insert into public.suppression_list(email,reason)values('fictional@example.invalid','hard_bounce')on conflict(email_normalized)do nothing;";
 await check('Concurrent idempotent recovery creates exactly one durable suppression',async()=>{const results=await Promise.allSettled([service(suppress),service(suppress)]);assert.ok(results.every(x=>x.status==='fulfilled'));assert.equal(await run('select count(*)from public.suppression_list'),'1');assert.equal(await run('select count(*)from public.resend_webhook_events'),'1');});
 await check('Existing stop reason cannot be removed or overwritten by replay',async()=>{await service("insert into public.suppression_list(email,reason)values(' FICTIONAL@EXAMPLE.INVALID ','complaint')on conflict(email_normalized)do nothing;");assert.equal(await run('select reason from public.suppression_list'),'hard_bounce');});
 await check('Terminal message status predicates preserve bounce/complaint; normal delivery can advance',async()=>{await service("insert into public.messages values(1,'bounced'),(2,'complained'),(3,'sent'),(4,null);update public.messages set status='delivered' where status is null or status not in('bounced','complained');update public.messages set status='bounced' where id=2 and(status is null or status<>'complained');");assert.equal(await run('select string_agg(status,\',\' order by id)from public.messages'),'bounced,complained,delivered,delivered');});
 result.status='passed';
}catch(e){result.status='failed';result.failure=owned?owned.cluster.scrub(e.stderr||e.message):String(e.message);process.exitCode=1;}
finally{if(owned){result.cleanup=await owned.close();if(!result.cleanup){result.status='blocked';process.exitCode=1;}}await save();}
