// No connection, persistent storage, migration execution or scheduled jobs.
// Each synthetic scenario rolls back, including all role and schema definitions.
import {test,after} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {ownerFixtureQuery} from "../isolation/fixture.mjs";

const db=new PGlite();
after(()=>db.close());
const read=file=>readFileSync(new URL(file,import.meta.url),"utf8");
const template=read("reporting.sql.in");
const original=read("../preflight.sql").trim().slice(0,-1);
// Test a possible future owner model only in RAM. Preserve all existing
// checks of writes, transport, sequence, dispatch capability and timezone.
const direct=`has_schema_privilege('service_role','cron','USAGE')
      and has_table_privilege('service_role','cron.job','SELECT')
      and has_table_privilege('service_role','cron.job_run_details','SELECT')`;
assert.ok(original.includes(direct));
const candidate=original.replace(direct,`(select bool_and(
      not has_schema_privilege(role_name,'cron','USAGE')
      and not has_schema_privilege(role_name,'net','USAGE')
      and not has_any_column_privilege(role_name,'cron.job','SELECT')
      and not has_any_column_privilege(role_name,'cron.job_run_details','SELECT')
      and not has_sequence_privilege(role_name,'net.http_request_queue_id_seq','USAGE,SELECT')
    ) from app)`);
const fixture=`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema automation;
  create schema cron;
  create schema net;
  set local cron.timezone='UTC';
  create table cron.job (n int);
  create table cron.job_run_details (n int);
  create table net._http_response (n int);
  create table net.http_request_queue (n int);
  create sequence net.http_request_queue_id_seq;
  create table automation.eddy_scheduler_completion (n int);
  create function automation.eddy_verified_scheduler_receipts() returns int language sql as 'select 1';
  create function public.get_eddy_scheduler_monitor() returns jsonb language sql stable
    as $fixture$ ${ownerFixtureQuery} $fixture$;
  revoke execute on function automation.eddy_verified_scheduler_receipts(),
    public.get_eddy_scheduler_monitor() from public;
`;
const run=sql=>db.exec(sql);
const scalar=async sql=>(await db.query("select "+sql+" as result")).rows[0].result;
const refresh=()=>scalar("eddy_reporting.refresh()");
const rpc="public.get_eddy_protected_scheduler_monitor()";
const asReader=async()=>{
  await run("set local role service_role");
  try {return await scalar(rpc);} finally {await run("reset role");}
};
const approval=`update eddy_reporting.snapshot set
  approved_at=now()-interval '2 days',approved_until=now()+interval '1 hour'`;
const warmed=`update eddy_reporting.snapshot set trusted_since=now()-interval '24 hours 10 minutes',
  observed_at=now()-interval '30 seconds',report=null`;
function scenario(title,fn,guard=candidate){
  test(title,async()=>{
    await run("begin");
    try {
      await run(fixture+`
        create function automation.eddy_evidence_trusted() returns boolean language sql stable
          as $check$ select trusted from (${guard}) t $check$;
        revoke execute on function automation.eddy_evidence_trusted() from public;
      `+template);
      await fn();
    } finally {
      await run("rollback");
      assert.equal(await scalar("to_regclass('eddy_reporting.snapshot')"),null);
    }
  });
}

scenario("unchanged preflight cannot certify the protected configuration",async()=>{
  await run(approval+";"+warmed);
  assert.equal(await refresh(),"blocked");
  await run("grant usage on schema cron to service_role; grant select on cron.job,cron.job_run_details to service_role");
  assert.equal(await scalar("automation.eddy_evidence_trusted()"),true);
  assert.equal(await refresh(),"blocked");
  assert.equal(await asReader(),null);
},original);

scenario("unapproved, warming and interrupted observation windows reveal nothing",async()=>{
  assert.equal(await refresh(),"blocked");
  assert.equal(await asReader(),null);
  await run(approval);
  assert.equal(await refresh(),"warming");
  await run(warmed+";update eddy_reporting.snapshot set observed_at=now()-interval '61 seconds'");
  assert.equal(await refresh(),"warming");
  assert.equal(await asReader(),null);
});

scenario("synthetic owner query publishes a safe report, expires it and rejects a replay",async()=>{
  await run(approval+";"+warmed);
  assert.equal(await refresh(),"published");
  const result=await asReader();
  assert.equal(result.rows.length,16);
  assert.equal(result.blocked,false);
  assert.doesNotMatch(JSON.stringify(result),/diagnostic|select |command|request|token|headers/i);
  const dirty=await db.query(`select eddy_reporting.project(report || '{"extra":1}',now(),trusted_since)
    as report from eddy_reporting.snapshot`);
  assert.equal(dirty.rows[0].report,null);
  await run("savepoint valid; update eddy_reporting.snapshot set trusted_since=now()-interval '25 hours', observed_at=now()-interval '60 seconds'");
  assert.equal(await asReader(),null);
  await run("rollback to valid; grant usage on schema net to authenticated");
  assert.equal(await asReader(),null);
  await run("rollback to valid");
  assert.equal(await refresh(),"blocked");
  assert.equal(await asReader(),null);
});

scenario("approval expires before the report and prevents a new publication",async()=>{
  await run(approval+";"+warmed);
  assert.equal(await refresh(),"published");
  await run(`update eddy_reporting.snapshot set trusted_since=now()-interval '25 hours',
    observed_at=now()-interval '5 seconds',approved_until=now()-interval '1 second'`);
  assert.equal(await asReader(),null);
  assert.equal(await refresh(),"blocked");
  assert.equal(await scalar("(select report from eddy_reporting.snapshot)"),null);
});

scenario("a missing async receipt reaches the reader only as a blocked summary",async()=>{
  await run(approval+";"+warmed);
  const query=ownerFixtureQuery.replace("then 'normal' else 'normal'", "then 'missing' else 'normal'");
  assert.notEqual(query,ownerFixtureQuery);
  await run(`create or replace function public.get_eddy_scheduler_monitor() returns jsonb
    language sql stable as $fixture$ ${query} $fixture$`);
  assert.equal(await refresh(),"published");
  const result=await asReader();
  assert.equal(result.blocked,true);
  assert.equal(result.rows.find(row=>row.name==="conversion-health-monitor").state,"unverified");
});

scenario("even a bypass-RLS service reader cannot reach private evidence or publisher",async()=>{
  await run(approval+";"+warmed);
  assert.equal(await refresh(),"published");
  for(const role of ["anon","authenticated","service_role"]){
    await run("set local role "+role);
    const denied=["select * from eddy_reporting.snapshot","update eddy_reporting.snapshot set report=null",
      "select eddy_reporting.refresh()","select public.get_eddy_scheduler_monitor()",
      "select * from cron.job_run_details","delete from cron.job_run_details",
      "select * from net._http_response","select * from automation.eddy_scheduler_completion"];
    if(role!=="service_role") denied.push("select "+rpc,"select * from eddy_reporting.fresh");
    for(const query of denied){
      await run("savepoint denied");
      await assert.rejects(()=>db.query(query),{code:"42501"},role+" "+query);
      await run("rollback to denied; release denied");
    }
    await run("reset role");
  }
});

scenario("inherited and direct permission drift quarantine the owner report",async()=>{
  await run(approval);
  for(const grant of [
    "grant delete on cron.job_run_details to public",
    "grant select on net._http_response to service_role",
    "grant update on sequence net.http_request_queue_id_seq to authenticated",
    "grant execute on function public.get_eddy_scheduler_monitor() to service_role",
    "grant select on automation.eddy_scheduler_completion to service_role",
    "grant select(report) on eddy_reporting.fresh to authenticated",
    "grant update(report) on eddy_reporting.snapshot to anon"
  ]){
    await run("savepoint safe;"+warmed+";"+grant);
    assert.equal(await refresh(),"blocked",grant);
    assert.equal(await asReader(),null);
    await run("rollback to safe; release safe");
  }
});

// Reuse the real protected publisher and reader. All other inputs are fictional.
// Only the candidate read function runs. No trigger or production routine runs.
const gate=read("release-guard.sql.in");
const releaseFixture=`
  create table public.final_production_certifications(
    id integer, status text, created_at timestamptz, started_at timestamptz,
    observation_ends_at timestamptz, signed_off_at timestamptz, signed_off_by text,
    latest_checks jsonb, preflight_evidence jsonb);
  insert into public.final_production_certifications values (
    1,'ready_for_signoff',now()-interval '25 hours',now()-interval '25 hours',now()-interval '1 hour',
    null,null,'[{"key":"core_jobs","passed":true}]',
    '{"stripe_verified":true,"automated_tests_passed":true,"production_build_passed":true,
      "cross_browser_forms_verified":true,"office_access_verified":true,
      "email_auth_inbox_verified":true,"scheduled_automations_verified":true,
      "security_advisors_reviewed":true,"controlled_load_passed":true,
      "hosted_delivery_reviewed":true}');
  create table public.final_certification_observations as
    select 1 as certification_id,now()-i*interval '1 hour' observed_at,0 critical_incidents,
      0 failed_core_jobs,0 failed_notifications,0 stripe_reconciliation_issues,
      'healthy'::text health_status,'healthy'::text mailbox_status from generate_series(0,23) i;
  create table public.launch_readiness_snapshots as select 1 id,'ready'::text status,
    0 blocker_count,now() created_at,'[]'::jsonb checks;
  create table public.production_incidents(status text,severity text);
  create table public.eddy_sales_tasks(status text,priority text,source text,due_at timestamptz);
  create table public.eddy_sales_deals(outcome text,next_action text,next_action_due_at timestamptz);
  create table public.b2b_certification_runs as
    select 1 id, 'passed'::text status,12 passed_count,0 failed_count,0 external_messages_sent,
      now()-interval '26 hours' started_at, now()-interval '25 hours' completed_at,
      jsonb_agg(jsonb_build_object('key',k,'passed',true)) checkpoints
    from unnest(array['three_capture_pages','qualification_fields','crm_sync','deal_creation',
      'notifications','response_tasks','followups','december_risk','deposit_attribution',
      'portal_handoff','duplicate_safety','zero_external_messages']) k;
  create table public.mailbox_sync_state as select 'healthy'::text status,now() last_synced_at,now() updated_at;
  grant select on public.final_production_certifications,public.final_certification_observations,
    public.launch_readiness_snapshots,public.production_incidents,public.eddy_sales_tasks,
    public.eddy_sales_deals,public.b2b_certification_runs,public.mailbox_sync_state to service_role;
`;
const decision=async()=>{
  const sql="public.get_eddy_release_guard()";
  assert.ok((await scalar(sql)).problems.includes("scheduler"),"owner cannot impersonate the service reader");
  await run("set local role service_role");
  const office=await scalar(sql);
  await run("reset role");
  return office;
};
async function ready(){
  await run(releaseFixture+gate+approval+";"+warmed);
  assert.equal(await refresh(),"published");
}
async function block(change,expected){
  await run("savepoint prior;"+change);
  assert.deepEqual((await decision()).problems,[expected],change);
  await run("rollback to prior;release prior");
}
scenario("server sign-off and service activation use the same fresh protected evidence",async()=>{
  await ready();
  assert.equal(await scalar(rpc),null,"public RPC stays service-only");
  const unsigned=await decision();
  assert.deepEqual(unsigned.problems,[]);
  assert.equal(unsigned.signed,false);
  assert.equal(unsigned.state,"ready_for_signoff");
  // Model an independently signed run. The guard itself never grants sign-off.
  await run("update public.final_production_certifications set status='passed',signed_off_by='Fictional reviewer',signed_off_at=now()");
  const signed=await decision();
  assert.equal(signed.signed,true);
  assert.equal(signed.watchClear,true);
  assert.deepEqual(signed.problems,[]);
  for(const role of ["anon","authenticated"]){
    await run("savepoint restricted; set local role "+role);
    await assert.rejects(()=>scalar("public.get_eddy_release_guard()"),{code:"42501"});
    await run("rollback to restricted;release restricted");
  }
  await block("update eddy_reporting.snapshot set report=null","scheduler");
  await block("grant usage on schema cron to service_role","scheduler");
  await block("grant usage on schema net to authenticated","scheduler");
  assert.deepEqual((await decision()).problems,[]);
});

scenario("missing, interrupted and stale observations cannot inherit a green decision",async()=>{
  await run(releaseFixture+gate+approval);
  assert.deepEqual((await decision()).problems,["scheduler"]);
  await run(warmed+";update eddy_reporting.snapshot set observed_at=now()-interval '61 seconds'");
  assert.equal(await refresh(),"warming");
  assert.deepEqual((await decision()).problems,["scheduler"]);
  await run(warmed);
  assert.equal(await refresh(),"published");
  assert.deepEqual((await decision()).problems,[]);
  await block(`update eddy_reporting.snapshot set trusted_since=now()-interval '25 hours',
    observed_at=now()-interval '60 seconds',report=jsonb_set(report,'{asOf}',to_jsonb(now()-interval '60 seconds'))`,"scheduler");
  await block("update eddy_reporting.snapshot set report=jsonb_set(report,'{asOf}',to_jsonb(now()+interval '1 second'))","scheduler");
  assert.equal(await refresh(),"blocked");
  assert.deepEqual((await decision()).problems,["scheduler"]);
});

scenario("a healthy dashboard flag cannot override contradictory worker evidence",async()=>{
  await ready();
  for(const value of [
    "report #- '{rows,0}'", "jsonb_set(report,'{rows,1}',report#>'{rows,0}')",
    `jsonb_set(report,'{rows,0,state}','"unverified"')`,
    `jsonb_set(report,'{rows,1,name}','"unexpected"')`,
    "jsonb_set(report,'{rows,0,startup}','1')", "jsonb_set(report,'{failed24h}','1')",
    "jsonb_set(report,'{rows,0,succeededAt}','null')",
    `jsonb_set(report,'{rows,0,succeededAt}','"2027-02-31T00:00:00+00:00"')`,
    "jsonb_set(report,'{rows,0,succeededAt}',to_jsonb(now()+interval '10 seconds'))",
    "jsonb_set(report,'{rows}','{}')", "report || '{\"hidden\": true}'"
  ]) await block("update eddy_reporting.snapshot set report="+value,"scheduler");
});

scenario("all twelve checks and zero external messages are mandatory even with fresh reports",async()=>{
  await ready();
  for(const change of [
    "passed_count=7,checkpoints=checkpoints - 11 - 10 - 9 - 8 - 7",
    "checkpoints=jsonb_set(checkpoints,'{1}',checkpoints->0)",
    "checkpoints=jsonb_set(checkpoints,'{0,passed}','false')",
    "checkpoints=checkpoints #- '{0,passed}'",
    "checkpoints=jsonb_set(checkpoints,'{0,key}','\"unknown\"')",
    "external_messages_sent=1","completed_at=null","status='failed'"
  ]) await block("update public.b2b_certification_runs set "+change,"b2b");
  for(const [change,reason] of [
    ["update public.final_production_certifications set preflight_evidence=preflight_evidence-'stripe_verified'","stripe"],
    [`update public.final_production_certifications set latest_checks=latest_checks || '[{"key":"core_jobs","passed":false}]'`,"core_jobs"],
    ["update public.final_certification_observations set failed_core_jobs=null where observed_at=now()","observation"],
    ["update public.final_certification_observations set failed_core_jobs=1 where observed_at=now()","observation"],
    ["insert into public.production_incidents values ('open','high')","incidents"],
    ["update public.mailbox_sync_state set status='stale'","mailbox"],
    ["insert into public.eddy_sales_tasks values ('open','high','inbound',now()-interval '1 second')","tasks"],
    ["insert into public.eddy_sales_deals values ('open',null,null)","deals"],
    ["update public.launch_readiness_snapshots set created_at=now()-interval '36 minutes'","stale_snapshot"]
  ]) await block(change,reason);
});
