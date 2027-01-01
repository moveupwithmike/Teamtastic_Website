// Offline only. No installed schema, DDL, migration execution or worker calls.
// Run with @electric-sql/pglite 0.3.14 available to this script.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../../supabase/migrations/20270101201000_eddy_async_completion.sql");
const receipts = read("../../supabase/migrations/20270101193500_eddy_verified_scheduler_receipts.sql");
const control = read("collector.sql.in");
const guard = read("preflight.sql").split("\n").slice(1).join("\n").trim().slice(0,-1);
const db = new PGlite();
after(() => db.close());

test("same decision before hooks and on each collection, with original runtime refusal intact", () => {
  assert.ok(migration.includes("select trusted from (\n"+guard+"\n) as decision"));
  const first = migration.indexOf("automation.eddy_evidence_trusted() is not true");
  assert.ok(first>0 && first<migration.indexOf("create table automation.eddy_dispatch"));
  const collector = migration.split("$collect$")[1];
  assert.match(collector,/eddy_evidence_trusted\(\) is not true/);
  assert.match(collector,/has_any_column_privilege\(a,rel,'INSERT,UPDATE'\)/);
  assert.match(collector,/has_table_privilege\(a,rel,'DELETE,TRUNCATE'\)/);
  assert.ok(!/cron\.(un)?schedule\s*\(/i.test(migration));
  assert.ok(!/\b(insert into|update\s+net\.|alter|delete from|create|drop|grant|revoke)\b/i.test(guard));
});

test("schedule is opt-in and separate, no named upsert or business action", () => {
  assert.match(control,/explicit_owner_action_required/);
  assert.match(control,/session_user <> 'postgres' or current_user <> 'postgres'/);
  assert.match(control,/pg_try_advisory_xact_lock/);
  assert.match(control,/has_function_privilege/);
  assert.match(control,/review_existing_collector/);
  assert.match(control,/eddy_evidence_trusted\(\) is not true/);
  assert.equal(control.match(/cron\.schedule\(/g)?.length,1);
  assert.match(control,/cron\.schedule\('30 seconds',stmt\)/);
  assert.match(control,/stmt constant text := 'select automation.eddy_collect_completions\(\);'/);
  assert.match(control,/target\.jobname is null.*target\.username='postgres'.*target\.database=current_database\(\)/);
  assert.ok(control.indexOf("unexpected_collector_identity")<control.indexOf("cron.unschedule(ident)"));
  assert.doesNotMatch(control,/http_post|grant |revoke |alter_job|outbound_mode|dispatch_state/i);
});

// Substitute synthetic permission results for catalog lookups only. Exercise
// the exact SQL aggregation with an in-memory, unconnected PostgreSQL engine.
const assess = guard.slice(guard.indexOf("assessment as ("));
const simulated = `with access_matrix as (
  select i<=$1 as can_change,i<=$2 as can_read_transport from generate_series(1,$3::int) i
), prerequisites as (
  select $4::boolean as sequence_safe,$5::boolean as dispatch_ready,$6::boolean as monitor_ready
), `+assess;
for(const [title,w,r,n,s,d,m,expected] of [
  ["reviewed privileges",0,0,12,true,true,true,true],
  ["multiple unsafe privileges",2,1,12,false,true,true,false],
  ["single write",1,0,12,true,true,true,false],
  ["transport disclosure",0,1,12,true,true,true,false],
  ["missing evidence",0,0,11,true,true,true,false],
  ["resettable request sequence",0,0,12,false,true,true,false],
  ["lost dispatch privilege",0,0,12,true,false,true,false],
  ["lost monitor privilege",0,0,12,true,true,false,false],
  ["unknown monitor",0,0,12,true,true,null,false],
  ["unknown grants",null,0,12,true,true,true,false],
]) test(title,async()=>{
  const result=await db.query(simulated,[w,r,n,s,d,m]);
  assert.equal(result.rows[0].trusted,expected);
});

const match = receipts.split("$matches$")[1]
  .replaceAll("p_name","$1::text").replaceAll("p_requests","$2::uuid[]")
  .replaceAll("p_results","$3::jsonb").replaceAll("p_empty_confirmed","$4::boolean");
const id="cde26002-4055-4994-b399-75960716380d";
const second="ccc26002-4055-4994-b399-75960716380d";
for(const [job,outcome,idle] of [
  ["conversion-health-monitor","audit_healthy",false],
  ["gmail-reply-ingestion","sync_completed",false],
  ["teamtastic-daily-report","report_sent",false],
  ["process-event-lifecycle-jobs","jobs_reconciled",true],
  ["retry-pending-lead-notifications","notification_reconciled",true],
  ["sync-marketing-performance","sync_saved",false]
]) test(job+" requires exact outcomes, unique results and a verified idle scan",async()=>{
  const good={request_id:id,outcome};
  for(const [ids,results,empty,expected] of [
    [[id],[good],false,true],[[id],[{...good,outcome:"failed"}],false,false],
    [[id],[good,good],false,false],[[id,second],[good],false,false],
    [[id],[{...good,request_id:second}],false,false],[[id],[],false,false],
    [[],[],true,idle],[[],[],false,false]
  ]){
    const res=await db.query("select ("+match+") as accepted",[job,"{"+ids.join(",")+"}",JSON.stringify(results),empty]);
    assert.equal(res.rows[0].accepted,expected);
  }
});
test("receipt window includes ten minutes and rejects late or future results",async()=>{
  const window=receipts.match(/r\.completed_at between r\.ended_at and least\(now\(\),r\.ended_at\+interval '10 minutes'\)/)[0];
  const res=await db.query(`select (${window}) as ok from (select now()-interval '11 minutes' as ended_at,
    now()-interval '11 minutes'+i*interval '1 second' as completed_at,i from unnest(array[-1,0,30,600,601,661]) i) r order by i`);
  assert.deepEqual(res.rows.map(r=>r.ok),[false,true,true,true,false,false]);
});
test("timeouts retain evidence and only a later completed run of the same job counts", async()=>{
  const report=read("timeout-report.sql");
  const jobs=read("../../supabase/migrations/20270101194000_eddy_scheduler_evidence.sql");
  const expected=[...jobs.matchAll(/^  \('([^']+)', '/gm)].map(m=>m[1]);
  assert.equal(expected.length,16);
  for(const name of expected) assert.ok(report.includes("('"+name+"')"));
  const sql=report.replace("cron.job_run_details", `(values
    (1,null,now()-interval '1 hour','failed',null,'startup timeout'),
    (1,now()-interval '30 minutes',now()-interval '29 minutes','succeeded',1,null),
    (2,now()-interval '2 hours',now()-interval '1 hour','succeeded',2,null),
    (2,null,now()-interval '45 minutes','failed',null,'startup timeout'),
    (2,now()-interval '12 minutes',null,'succeeded',3,null),
    (2,null,now()-interval '25 hours','failed',null,'startup timeout'),
    (3,null,now()-interval '30 minutes','failed',null,'startup timeout'),
    (4,now()-interval '20 minutes',now()-interval '19 minutes','failed',4,'startup timeout')
  ) as d(jobid,start_time,end_time,status,job_pid,return_message)`)
    .replace("return_message) d left join cron.job j",`return_message) left join (values
    (1,'gmail-reply-ingestion'),(2,'warm-relationship-reactivation'),(3,'other')
    ) j(jobid,jobname)`);
  const result=(await db.query(sql)).rows[0];
  assert.equal(Number(result.startup_timeouts),3);
  assert.equal(Number(result.monitored_timeouts),2);
  assert.equal(Number(result.monitored_with_later_success),1);
  assert.deepEqual(result.still_waiting,["warm-relationship-reactivation"]);
});
