-- Replace the service-only reader. No schedule or worker is changed.
-- Match reviewed, credential-free SQL literals exactly. Never return job SQL,
-- exception text, receipts, user identifiers or transport payloads to Office.
create or replace function public.get_eddy_scheduler_monitor()
returns jsonb language sql stable security invoker set search_path='' as $monitor$
with expected(name, schedule, period_minutes, offset_minutes, operation, needs_receipt) as (values
  ('holiday-sla-escalation', '*/5 * * * *', 5, 0, 'select automation.escalate_holiday_sla();', false),
  ('production-incident-monitor', '*/5 * * * *', 5, 0, 'select automation.collect_production_incidents();', false),
  ('holiday-sla-maintenance', '*/15 * * * *', 15, 0, 'select automation.refresh_holiday_sla_tasks();', false),
  ('conversion-health-monitor', '10 12 * * *', 1440, 730, 'select automation.trigger_conversion_health_monitor();', true),
  ('prepare-daily-growth-brief', '20 11 * * *', 1440, 680, 'select automation.prepare_growth_brief(current_date);', false),
  ('prepare-growth-experiment-queue', '30 11 * * *', 1440, 690, 'select automation.prepare_growth_experiment_queue(); select automation.refresh_growth_experiment_metrics();', false),
  ('prepare-daily-growth-agenda', '0 12 * * *', 1440, 720, 'select automation.prepare_daily_growth_agenda(current_date);', false),
  ('gmail-reply-ingestion', '*/5 * * * *', 5, 0, 'select automation.trigger_gmail_reply_ingestion();', true),
  ('teamtastic-daily-report', '30 12 * * *', 1440, 750, 'select automation.trigger_daily_sales_report();', true),
  ('client-action-retention', '17 * * * *', 60, 17, 'select private.prune_client_actions()', false),
  ('warm-relationship-reactivation', '17 13 * * *', 1440, 797, 'select automation.queue_closed_lost_reactivations();', false),
  ('final-production-certification-monitor', '15 * * * *', 60, 15, 'select automation.observe_final_production_certifications();', false),
  ('launch-readiness-watchlist', '*/15 * * * *', 15, 0, 'select automation.evaluate_launch_readiness();', false),
  ('process-event-lifecycle-jobs', '* * * * *', 1, 0, 'select public.trigger_event_lifecycle_worker();', true),
  ('retry-pending-lead-notifications', '*/5 * * * *', 5, 0, 'select public.retry_pending_lead_notifications();', true),
  ('sync-marketing-performance', '5 12 * * *', 1440, 725, 'select automation.trigger_marketing_performance_sync();', true)
), inventory as (
  select e.name, e.operation, e.needs_receipt, e.period_minutes,
    make_interval(mins=>e.period_minutes) as period,
    make_interval(mins=>least(10,e.period_minutes)) as grace,
    min(j.jobid) as id, count(j.jobid) as matches, bool_and(j.active) as enabled,
    bool_and(j.schedule=e.schedule and j.database=current_database()
      and j.username='postgres' and j.command=e.operation) as configured,
    date_bin(make_interval(mins=>e.period_minutes),
      now()-make_interval(mins=>least(10,e.period_minutes)),
      timestamptz '2000-01-01 00:00:00+00'+make_interval(mins=>e.offset_minutes)) as due
  from expected e left join cron.job j on j.jobname=e.name
  group by e.name,e.operation,e.needs_receipt,e.period_minutes,e.offset_minutes
), jobs as (
  select i.*, i.due-interval '24 hours'+i.period as first_slot from inventory i
), bounds as (
  select coalesce(max(runid),0)-150000 as floor_id from cron.job_run_details
), history as (
  -- A startup failure can have a known end but no start. Only trust a
  -- separate, dated start to prove the log window reaches back a full day.
  select exists(select 1 from cron.job_run_details d
    where d.runid > (select floor_id from bounds)
      and isfinite(d.start_time) and d.start_time<=now()-interval '24 hours') as complete
), recent as (
  select j.id,j.name,j.needs_receipt,j.due,j.first_slot,j.grace,
    d.runid,d.start_time,d.end_time,d.status,
    case when isfinite(d.start_time) then date_bin(j.period,d.start_time,j.due) end as slot,
    (d.command=j.operation and d.username='postgres' and d.database=current_database()) is true as identity_ok,
    case when d.job_pid is not null then 'execution'
         when d.return_message ilike '%startup timeout%' then 'startup'
         else 'unknown' end as kind,
    case when d.status='failed' and coalesce(d.end_time,d.start_time)>=now()-interval '24 hours'
      then coalesce(d.end_time,d.start_time) end as failed_at
  from cron.job_run_details d join jobs j on j.id=d.jobid
  where d.runid > (select floor_id from bounds)
    and (d.start_time>=least(j.first_slot,now()-interval '24 hours')
      or d.end_time>=now()-interval '24 hours'
      or (d.start_time is null and d.end_time is null))
), receipts as (
  -- An ambiguous receipt is insufficient, even when one record matches.
  select job_id,run_id,min(job_name) as job_name,min(started_at) as started_at,
    min(ended_at) as ended_at
  from automation.eddy_verified_scheduler_receipts()
  group by job_id,run_id having count(*)=1
), runs as (
  -- Count starts before checking eligibility. A retry or manual invocation
  -- cannot disguise a second attempt within the same UTC slot.
  select r.*,count(*) over(partition by r.id,r.slot) as starts,
    v.run_id is not null as receipt_verified,
    slot between first_slot and due as matured
  from recent r
  left join receipts v on r.needs_receipt and v.job_name=r.name and v.job_id=r.id
    and v.run_id=r.runid and v.started_at=r.start_time and v.ended_at=r.end_time
), stats as (
  select id,
    bool_and(identity_ok) as identity_ok,
    bool_or(starts>1 and slot is not null) as duplicated,
    bool_or(start_time>=slot+grace) as late,
    count(*) filter(where matured and starts=1 and start_time<slot+grace
      and end_time is not null and (status='succeeded' or failed_at is not null)) as covered,
    bool_or(needs_receipt and matured and status='succeeded' and not receipt_verified) as unverified,
    max(start_time) filter(where status='succeeded' and end_time is not null) as success_start,
    max(end_time) filter(where status='succeeded') as succeeded,
    max(failed_at) as failed,
    count(*) filter(where failed_at is not null and kind='startup') as startup,
    count(*) filter(where failed_at is not null and kind='execution') as execution,
    count(*) filter(where failed_at is not null and kind='unknown') as unknown_count,
    bool_or(start_time is null or start_time>now() or end_time>now() or end_time<start_time
      or (status='succeeded' and end_time is null) or status is null
      or (status not in ('failed','succeeded') and (matured or end_time is not null))) as uncertain
  from runs group by id
), checked as (
  select j.name,s.failed,s.succeeded,coalesce(s.startup,0) as startup,
    coalesce(s.execution,0) as execution,coalesce(s.unknown_count,0) as unknown_count,
    case
      when j.matches=0 then 'missing'
      when j.enabled is not true then 'disabled'
      when j.matches<>1 or j.configured is not true or s.identity_ok is false
        or coalesce(current_setting('cron.timezone',true),'') not in ('GMT','UTC') then 'changed'
      when s.uncertain then 'uncertain'
      when s.duplicated then 'duplicate'
      when s.late then 'late'
      when s.failed is not null and (s.success_start is null or s.success_start<=s.failed)
        then case when s.failed>=j.due then 'awaiting' else 'stale' end
      when s.success_start is null or s.success_start<j.due then 'stale'
      when s.covered is distinct from 1440/j.period_minutes then 'uncertain'
      when s.unverified then 'unverified'
      when s.failed is not null then 'recovered'
      else 'current' end as state
  from jobs j left join stats s on s.id=j.id
)
select jsonb_build_object('version',1,'asOf',now(),
  'blocked',not (select complete from history) or bool_or(state not in ('current','recovered')),
  'complete24h',(select complete from history),
  'failed24h',sum(startup+execution+unknown_count),
  'rows',jsonb_agg(jsonb_build_object('name',name,'state',state,
    'failedAt',failed,'succeededAt',succeeded,'startup',startup,'execution',execution,'unknown',unknown_count)
    order by name))
from checked;
$monitor$;
revoke all on function public.get_eddy_scheduler_monitor() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_scheduler_monitor() to service_role;
