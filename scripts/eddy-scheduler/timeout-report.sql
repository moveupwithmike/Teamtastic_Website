-- Read-only. Later scheduler success does not prove worker completion.
with monitored(name) as (values
  ('holiday-sla-escalation'),
  ('production-incident-monitor'),
  ('holiday-sla-maintenance'),
  ('conversion-health-monitor'),
  ('prepare-daily-growth-brief'),
  ('prepare-growth-experiment-queue'),
  ('prepare-daily-growth-agenda'),
  ('gmail-reply-ingestion'),
  ('teamtastic-daily-report'),
  ('client-action-retention'),
  ('warm-relationship-reactivation'),
  ('final-production-certification-monitor'),
  ('launch-readiness-watchlist'),
  ('process-event-lifecycle-jobs'),
  ('retry-pending-lead-notifications'),
  ('sync-marketing-performance')
), recent as (
  select d.jobid,m.name,d.status,d.start_time,d.end_time,
    (d.status='failed' and d.job_pid is null and d.return_message ilike '%startup timeout%') is true as timed_out
  from cron.job_run_details d left join cron.job j on j.jobid=d.jobid
    left join monitored m on j.jobname=m.name
  where coalesce(d.end_time,d.start_time) between now()-interval '24 hours' and now()
), failures as (
  select jobid,name,count(*) as failed,max(end_time) as latest from recent where timed_out group by jobid,name
), recovered as (
  select f.*,exists(select 1 from recent s where s.jobid=f.jobid
    and s.status='succeeded' and s.start_time>f.latest and s.end_time>=s.start_time) as later_success
  from failures f
)
select count(*) as schedules,coalesce(sum(failed),0) as startup_timeouts,
  count(name) as monitored_schedules,coalesce(sum(failed) filter(where name is not null),0) as monitored_timeouts,
  count(name) filter(where later_success) as monitored_with_later_success,
  array_agg(name order by name) filter(where name is not null and not later_success) as still_waiting
from recovered;
