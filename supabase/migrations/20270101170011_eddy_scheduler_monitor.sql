-- Read-only scheduler evidence for the authenticated Office server. No retry,
-- scheduling, task changes, delivery claims, commands, payloads or error text.
create function public.get_eddy_scheduler_monitor()
returns jsonb language sql stable security invoker set search_path='' as $$
with
-- Anchor every expected slot in UTC. An unexpected cadence or duplicate name
-- must be reviewed before this evidence can be used for launch.
expected(name, schedule, period_minutes, offset_minutes) as (values
  ('holiday-sla-escalation', '*/5 * * * *', 5, 0),
  ('production-incident-monitor', '*/5 * * * *', 5, 0),
  ('holiday-sla-maintenance', '*/15 * * * *', 15, 0),
  ('conversion-health-monitor', '10 12 * * *', 1440, 730),
  ('prepare-daily-growth-brief', '20 11 * * *', 1440, 680),
  ('prepare-growth-experiment-queue', '30 11 * * *', 1440, 690),
  ('prepare-daily-growth-agenda', '0 12 * * *', 1440, 720),
  ('gmail-reply-ingestion', '*/5 * * * *', 5, 0),
  ('teamtastic-daily-report', '30 12 * * *', 1440, 750),
  ('client-action-retention', '17 * * * *', 60, 17),
  ('warm-relationship-reactivation', '17 13 * * *', 1440, 797),
  ('final-production-certification-monitor', '15 * * * *', 60, 15),
  ('launch-readiness-watchlist', '*/15 * * * *', 15, 0),
  ('process-event-lifecycle-jobs', '* * * * *', 1, 0),
  ('retry-pending-lead-notifications', '*/5 * * * *', 5, 0),
  ('sync-marketing-performance', '5 12 * * *', 1440, 725)
), jobs as (
  select e.name, min(j.jobid) as id, count(j.jobid) as matches, bool_and(j.active) as enabled,
    bool_and(j.schedule=e.schedule and j.database=current_database() and j.username='postgres') as configured,
    date_bin(make_interval(mins=>e.period_minutes),
      now() - make_interval(mins=>least(10,e.period_minutes)),
      timestamptz '2000-01-01 00:00:00+00' + make_interval(mins=>e.offset_minutes)) as due
  from expected e left join cron.job j on j.jobname=e.name
  group by e.name,e.period_minutes,e.offset_minutes
), bounds as (
  -- Production indexes runid, not jobid or start_time. Bound the entire read,
  -- even under a burst of per-second jobs, and flag truncated history.
  select coalesce(max(runid),0)-150000 as floor_id from cron.job_run_details
), history as (
  select coalesce((select d.start_time <= now()-interval '24 hours'
    from cron.job_run_details d where d.runid > (select floor_id from bounds)
    order by d.runid limit 1),false) as complete
), recent as (
  select d.jobid, d.start_time, d.end_time, d.status,
    case when d.job_pid is not null then 'execution'
         when d.return_message ilike '%startup timeout%' then 'startup'
         else 'unknown' end as kind
  from cron.job_run_details d
  where d.runid > (select floor_id from bounds)
    and d.jobid in (select id from jobs)
    and (d.start_time>=now()-interval '25 hours' or d.end_time>=now()-interval '24 hours' or d.start_time is null)
), stats as (
  select jobid,
    max(start_time) filter(where status='succeeded' and end_time is not null) as success_start,
    max(end_time) filter(where status='succeeded') as succeeded,
    max(coalesce(end_time,start_time)) filter(where status='failed' and coalesce(end_time,start_time)>=now()-interval '24 hours') as failed,
    count(*) filter(where status='failed' and kind='startup' and coalesce(end_time,start_time)>=now()-interval '24 hours') as startup,
    count(*) filter(where status='failed' and kind='execution' and coalesce(end_time,start_time)>=now()-interval '24 hours') as execution,
    count(*) filter(where status='failed' and kind='unknown' and coalesce(end_time,start_time)>=now()-interval '24 hours') as unknown_count,
    bool_or(start_time is null or start_time>now() or end_time>now() or end_time<start_time
      or (status='succeeded' and end_time is null) or status is null
      or (status not in ('failed','succeeded') and start_time<now()-interval '10 minutes')) as uncertain
  from recent group by jobid
), checked as (
  select j.name, s.failed, s.succeeded, coalesce(s.startup,0) as startup,
    coalesce(s.execution,0) as execution, coalesce(s.unknown_count,0) as unknown_count,
    case
      when j.matches=0 then 'missing'
      when j.enabled is not true then 'disabled'
      when j.matches<>1 or j.configured is not true or
        coalesce(current_setting('cron.timezone', true),'') not in ('GMT','UTC') then 'changed'
      when s.uncertain then 'uncertain'
      when s.failed is not null and (s.success_start is null or s.success_start<=s.failed)
        then case when s.failed>=j.due then 'awaiting' else 'stale' end
      when s.success_start is null or s.success_start<j.due then 'stale'
      when s.failed is not null then 'recovered'
      else 'current' end as state
  from jobs j left join stats s on s.jobid=j.id
)
select jsonb_build_object('version',1,'asOf',now(),
  'blocked',not (select complete from history) or bool_or(state not in ('current','recovered')),
  'complete24h',(select complete from history),
  'failed24h',sum(startup+execution+unknown_count),
  'rows',jsonb_agg(jsonb_build_object('name',name,'state',state,
    'failedAt',failed,'succeededAt',succeeded,'startup',startup,'execution',execution,'unknown',unknown_count)
    order by name))
from checked;
$$;
revoke all on function public.get_eddy_scheduler_monitor() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_scheduler_monitor() to service_role;
