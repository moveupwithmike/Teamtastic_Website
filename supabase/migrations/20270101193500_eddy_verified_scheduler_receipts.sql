-- Unapplied local source. No jobs, providers or cron settings are changed.
-- One final batch receipt per run. Only a separately authorized database-side
-- collector may insert a record after correlating all expected request IDs
-- with completed business results. No authority is granted to application roles.
-- Never store request payloads, addresses, SQL, API keys or response bodies.
create table automation.eddy_scheduler_completion (
  run_id bigint primary key check (run_id > 0),
  job_id bigint not null check (job_id > 0),
  job_name text not null check (job_name in (
    'conversion-health-monitor','gmail-reply-ingestion','teamtastic-daily-report',
    'process-event-lifecycle-jobs','retry-pending-lead-notifications','sync-marketing-performance'
  )),
  batch_id uuid not null unique,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  completed_at timestamptz not null,
  expected_count integer not null check (expected_count between 0 and 100),
  confirmed_count integer not null check (confirmed_count between 0 and expected_count),
  outcome text not null check (outcome in ('verified','empty','failed','uncertain')),
  check (isfinite(started_at) and isfinite(ended_at) and isfinite(completed_at)
    and started_at <= ended_at and completed_at >= ended_at),
  check (outcome <> 'verified' or (confirmed_count > 0 and confirmed_count = expected_count)),
  check (outcome <> 'empty' or (expected_count = 0 and job_name in
    ('process-event-lifecycle-jobs','retry-pending-lead-notifications')))
);
alter table automation.eddy_scheduler_completion enable row level security;
revoke all on automation.eddy_scheduler_completion from public,anon,authenticated,service_role;
grant select on automation.eddy_scheduler_completion to service_role;
create policy eddy_completion_reader on automation.eddy_scheduler_completion
  for select to service_role using (true);
create index eddy_scheduler_completion_time on automation.eddy_scheduler_completion(started_at);

-- The monitor joins all five identity fields to pg_cron and verifies both
-- command definitions independently. There is no time-only or latest-run fallback.
create function automation.eddy_verified_scheduler_receipts()
returns table(job_name text, job_id bigint, run_id bigint, started_at timestamptz, ended_at timestamptz)
language sql stable security invoker set search_path='' as $receipts$
  select r.job_name,r.job_id,r.run_id,r.started_at,r.ended_at
  from automation.eddy_scheduler_completion r
  where r.started_at between now()-interval '25 hours' and now()
    and r.ended_at between r.started_at and now()
    and r.completed_at between r.ended_at and least(now(),r.ended_at+interval '10 minutes')
    and ((r.outcome='verified' and r.confirmed_count=r.expected_count and r.expected_count>0
          and (r.job_name in ('process-event-lifecycle-jobs','retry-pending-lead-notifications')
               or r.expected_count=1))
      or (r.outcome='empty' and r.expected_count=0 and r.confirmed_count=0
          and r.job_name in ('process-event-lifecycle-jobs','retry-pending-lead-notifications')))
$receipts$;
revoke all on function automation.eddy_verified_scheduler_receipts() from public,anon,authenticated,service_role;
grant execute on function automation.eddy_verified_scheduler_receipts() to service_role;

-- Private collector boundary. Only the owning database integration can call it.
-- The collector authenticates upstream receipts, supplies the sealed dispatch
-- manifest and corroborates zero-work scans. Never call this from Office.
-- The result array contains opaque request keys and normalized business outcomes.
-- No untrusted HTTP response or bare 2xx qualifies as a verified outcome.
create function automation.eddy_completion_matches(
  p_name text,p_requests uuid[],p_results jsonb,p_empty_confirmed boolean
) returns boolean language sql immutable security invoker set search_path='' as $matches$
  with expected as (
    select case p_name
      when 'conversion-health-monitor' then 'audit_healthy'
      when 'gmail-reply-ingestion' then 'sync_completed'
      when 'teamtastic-daily-report' then 'report_sent'
      when 'process-event-lifecycle-jobs' then 'jobs_reconciled'
      when 'retry-pending-lead-notifications' then 'notification_reconciled'
      when 'sync-marketing-performance' then 'sync_saved'
    end as required
  ), outcomes as (
    select item->>'request_id' as key, item->>'outcome' as outcome
    from jsonb_array_elements(case when jsonb_typeof(p_results)='array' then p_results else '[]'::jsonb end) item
  )
  select coalesce(jsonb_typeof(p_results)='array' and required is not null
    and cardinality(p_requests) between 0 and 100
    and cardinality(p_requests)=(select count(distinct id) from unnest(p_requests) id)
    and cardinality(p_requests)=(select count(*) from outcomes)
    and cardinality(p_requests)=(select count(distinct key) from outcomes)
    and case when cardinality(p_requests)=0 then
      p_empty_confirmed is true and p_name in ('process-event-lifecycle-jobs','retry-pending-lead-notifications')
    else p_empty_confirmed is false
      and (cardinality(p_requests)=1 or p_name in ('process-event-lifecycle-jobs','retry-pending-lead-notifications'))
      and not exists(select 1 from outcomes o where o.outcome is distinct from required
        or (o.key=any(p_requests::text[])) is not true)
    end,false)
  from expected
$matches$;
revoke all on function automation.eddy_completion_matches(text,uuid[],jsonb,boolean)
  from public,anon,authenticated,service_role;

create function automation.eddy_record_scheduler_completion(
  p_name text,p_job_id bigint,p_run_id bigint,p_started timestamptz,p_ended timestamptz,
  p_batch uuid,p_requests uuid[],p_results jsonb,p_empty_confirmed boolean
) returns void language plpgsql security invoker set search_path='' as $record$
declare
  t timestamptz := clock_timestamp();
begin
  if not exists(
    select 1 from cron.job_run_details d join cron.job j on j.jobid=d.jobid
    where j.jobname=p_name and j.active and d.jobid=p_job_id and d.runid=p_run_id
      and d.start_time=p_started and d.end_time=p_ended and d.status='succeeded'
      and d.command=j.command and d.username=j.username and d.username='postgres'
      and d.database=j.database and d.database=current_database()
      and t between d.end_time and d.end_time+interval '10 minutes'
  ) or automation.eddy_completion_matches(p_name,p_requests,p_results,p_empty_confirmed) is not true then
    raise exception 'unverified_scheduler_completion';
  end if;
  -- A replay or cross-run batch reuse violates a unique key. Never overwrite.
  insert into automation.eddy_scheduler_completion
    (job_name,job_id,run_id,started_at,ended_at,batch_id,completed_at,expected_count,confirmed_count,outcome)
  values(p_name,p_job_id,p_run_id,p_started,p_ended,p_batch,t,cardinality(p_requests),
    cardinality(p_requests),case when p_empty_confirmed then 'empty' else 'verified' end);
end
$record$;
revoke all on function automation.eddy_record_scheduler_completion(
  text,bigint,bigint,timestamptz,timestamptz,uuid,uuid[],jsonb,boolean
) from public,anon,authenticated,service_role;
