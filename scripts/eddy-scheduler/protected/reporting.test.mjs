import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const sql = readFileSync(new URL('./reporting.sql.in', import.meta.url), 'utf8')
  .replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const body = (name) => {
  const parts = sql.split('$' + name + '$');
  assert.equal(parts.length, 3);
  return parts[1];
};

test('template is isolated, starts unapproved and grants only filtered reads', () => {
  assert.doesNotMatch(sql, /security definer|cron\.|net\.|create policy|alter default privileges|drop |create or replace/i);
  assert.deepEqual(sql.match(/grant [^;]+;/gi), [
    'grant usage on schema eddy_reporting to service_role;',
    'grant select on eddy_reporting.fresh to service_role;',
    'grant execute on function public.get_eddy_protected_scheduler_monitor() to service_role;',
  ]);
  assert.match(sql, /alter table eddy_reporting\.snapshot enable row level security;/);
  assert.match(sql, /insert into eddy_reporting\.snapshot \(singleton\) values \(true\);/);
  assert.doesNotMatch(sql, /approved_(?:at|until) timestamptz default|set approved_/);
  assert.equal(sql.match(/from public, anon, authenticated, service_role;/g)?.length, 6);
  for (const target of ['refresh()', 'project(jsonb,timestamptz,timestamptz)']) {
    assert.ok(sql.includes('revoke all on function eddy_reporting.' + target +
      ' from public, anon, authenticated, service_role;'));
  }
});

test('owner-only heartbeat takes no inputs and preserves the existing evidence guard', () => {
  assert.match(sql, /create function eddy_reporting\.refresh\(\) returns text language plpgsql volatile security invoker set search_path='' set timezone='UTC'/);
  const refresh = body('refresh');
  assert.match(refresh, /session_user <> 'postgres' or current_user <> 'postgres'/);
  assert.match(refresh, /for update/);
  assert.match(refresh, /stamp timestamptz := transaction_timestamp\(\)/);
  assert.match(refresh, /prior.approved_at is null or stamp < prior.approved_at or stamp >= prior.approved_until/);
  assert.match(refresh, /automation\.eddy_evidence_trusted\(\) is not true/);
  assert.match(refresh, /array\['anon','authenticated','service_role'\]/);
  for (const schema of ['cron','net']) assert.ok(refresh.includes("has_schema_privilege(r,'" + schema + "','USAGE')"));
  for (const table of ['eddy_reporting.snapshot','automation.eddy_scheduler_completion']) {
    assert.ok(refresh.includes("has_any_column_privilege(r,'" + table + "','SELECT,INSERT,UPDATE')"));
  }
  assert.match(refresh, /stamp-prior\.observed_at > interval '60 seconds' then started := stamp/);
  assert.match(refresh, /if stamp-started >= interval '24 hours 10 minutes' then clean := eddy_reporting\.project\(public\.get_eddy_scheduler_monitor\(\),stamp,started\)/);
  assert.match(refresh, /if clean is null then raise exception/);
  assert.match(refresh, /exception when others then update eddy_reporting\.snapshot set trusted_since=null,observed_at=null,report=null where singleton; return 'blocked'/);
});

test('strict v1 reconstruction drops the whole report on duplicates, payloads or inconsistent counts', () => {
  const project = body('project');
  const names = project.split('array[')[1].split(']')[0].match(/'[a-z-]+'/g);
  assert.equal(names.length, 16);
  assert.equal(new Set(names).size, 16);
  assert.match(project, /jsonb_array_length\(raw->'rows'\) is distinct from cardinality\(names\)/);
  assert.match(project, /not \(job = any\(names\)\)/);
  assert.match(project, /names := array_remove\(names,job\)/);
  assert.match(project, /'name',job,'state',state,'startup',startup,'execution',execution_count, 'unknown',unknown_count,'failedAt',failed_at,'succeededAt',succeeded_at/);
  assert.match(project, /'version',1,'asOf',stamp,'blocked',blocked, 'complete24h',true,'failed24h',failures,'rows',projected/);
  assert.match(project, /cardinality\(names\)<>0 or result is distinct from raw then return null/);
  assert.doesNotMatch(project, /return raw/);
});

test('reader returns only the time-bounded summary and has no fallback', () => {
  assert.equal(body('reader').trim(), "select report from eddy_reporting.fresh where current_user='service_role'");
  const view = sql.split('create view eddy_reporting.fresh ')[1].split(';')[0];
  assert.match(view, /security_barrier=true.*select report from eddy_reporting\.snapshot where current_user='service_role'/);
  assert.match(view, /clock_timestamp\(\) < approved_until/);
  assert.match(view, /observed_at-trusted_since >= interval '24 hours 10 minutes'/);
  assert.match(view, /observed_at <= clock_timestamp\(\) and clock_timestamp\(\) < observed_at\+interval '60 seconds'/);
  assert.doesNotMatch(view, /join |automation\.|public\./i);
});

test("the candidate preserves invoker permissions and excludes raw scheduler paths",()=>{
  const gate=readFileSync(new URL("./release-guard.sql.in",import.meta.url),"utf8");
  assert.match(gate,/stable security invoker set search_path=''/i);
  assert.doesNotMatch(gate,/security definer|get_eddy_scheduler_monitor|\b(?:cron|net|automation)\.|\b(?:insert|update|delete|truncate|alter|drop)\b/i);
  assert.match(gate,/public\.get_eddy_protected_scheduler_monitor\(\) as monitor/);
  assert.doesNotMatch(gate,/eddy_reporting\.|'postgres'/);
  assert.match(gate,/revoke all on function public\.get_eddy_release_guard\(\) from public,anon,authenticated,service_role;/);
  assert.deepEqual(gate.match(/grant [^;]+;/gi),["grant execute on function public.get_eddy_release_guard() to service_role;"]);
});

test("sign-off and positive transitions recheck the same guard while emergency stops remain independent",()=>{
  const source=name=>readFileSync(new URL("../../../supabase/migrations/"+name+".sql",import.meta.url),"utf8");
  const binding=source("20270101171100_eddy_certification_safeguards");
  assert.match(binding,/evidence:=public\.get_eddy_release_guard\(\);/);
  assert.match(binding,/evidence->'problems'='\[\]'::jsonb/);
  assert.match(binding,/when \(new\.status='passed'\)\s*execute function automation\.eddy_guard_release_change\(\)/);
  assert.match(binding,/when \(new\.phase in \('inbound_pilot','proposal_pilot','live','controlled_scale'\)\)\s*execute function automation\.eddy_guard_release_change\(\)/);
  const stop=source("20270101195000_eddy_safe_recovery").split("$recovery$")[1];
  assert.match(stop,/p_action not in \('pause','rollback'\)/);
  assert.doesNotMatch(stop,/get_eddy_release_guard|scheduler_monitor|readiness/);
});
