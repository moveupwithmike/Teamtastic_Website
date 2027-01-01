-- Draft forward change. Preserve existing readiness history, observers, sign-off
-- policies and the transition RPC. Never promote, restart or clear a run at install.
-- Serialize starts even when two callers both see no active certification.
create unique index eddy_one_active_final_certification
  on public.final_production_certifications ((true))
  where status in ('running','ready_for_signoff');

-- Return only aggregate, typed evidence. No addresses, settings, notes or job SQL.
create function public.get_eddy_release_guard() returns jsonb
language sql stable security invoker set search_path='' as $guard$
with latest as (
  select c.*, coalesce(c.signed_off_at,now()) as cutoff
  from public.final_production_certifications c
  order by c.started_at desc,c.created_at desc,c.id desc limit 1
), observations as (
  select o.*,lag(o.observed_at) over(order by o.observed_at) as previous
  from public.final_certification_observations o join latest c on c.id=o.certification_id
  where o.observed_at between c.cutoff-interval '24 hours' and c.cutoff
), coverage as (
  select count(*) as samples,min(observed_at) as first_at,max(observed_at) as last_at,
    max(observed_at-previous) as longest_gap,
    bool_and(critical_incidents=0 and failed_core_jobs=0 and failed_notifications=0
      and stripe_reconciliation_issues=0 and health_status is not distinct from 'healthy'
      and mailbox_status is not distinct from 'healthy') as clean
  from observations
), watch as (
  select status,blocker_count,created_at,checks from public.launch_readiness_snapshots
  order by created_at desc,id desc limit 1
), evidence as (
  select c.id,c.status,c.signed_off_at,c.signed_off_by,
    w.status in ('ready','warning') and w.blocker_count=0 as watch_clear,
    -- A future expanded watchlist can itself require final sign-off. Allow
    -- that single circular dependency during signing, never during launch.
    w.status='blocked' and w.blocker_count=1 and
      w.checks @> '[{"key":"final_certification","blocking":true}]'::jsonb as only_signature,
    w.created_at between now()-interval '35 minutes' and now() as watch_current,
    c.observation_ends_at >= c.started_at+interval '24 hours'
      and c.observation_ends_at<=c.cutoff and c.cutoff<=now()
      and v.samples>=17 and v.longest_gap<=interval '90 minutes'
      and v.first_at<=c.cutoff-interval '22 hours 30 minutes'
      and v.last_at>=c.cutoff-interval '90 minutes' and v.clean as observed,
    c.preflight_evidence @> '{"stripe_verified":true}'::jsonb as stripe,
    c.preflight_evidence @> '{"automated_tests_passed":true,"production_build_passed":true,
      "cross_browser_forms_verified":true,"office_access_verified":true,
      "email_auth_inbox_verified":true,"scheduled_automations_verified":true,
      "security_advisors_reviewed":true,"controlled_load_passed":true,
      "hosted_delivery_reviewed":true}'::jsonb as preflight,
    c.latest_checks @> '[{"key":"core_jobs","passed":true}]'::jsonb as core_ok,
    (select count(*) from public.production_incidents
      where status<>'resolved' and severity in ('critical','high')) incidents,
    (select count(*) from public.eddy_sales_tasks
      where status in ('open','in_progress') and priority in ('urgent','high')
        and source is distinct from 'launch_watchlist' and due_at<now()) overdue,
    (select count(*) from public.eddy_sales_deals
      where outcome='open' and (nullif(btrim(next_action),'') is null
        or next_action_due_at is null or next_action_due_at<now())) deals,
    (select b.status='passed' and b.failed_count=0 and b.completed_at is not null
      from public.b2b_certification_runs b order by b.started_at desc,b.id desc limit 1) b2b,
    (select m.status='healthy' and m.last_synced_at between now()-interval '20 minutes' and now()
      from public.mailbox_sync_state m order by m.updated_at desc limit 1) mailbox,
    public.get_eddy_scheduler_monitor() as monitor
  from coverage v left join latest c on true left join watch w on true
), decision as (
  select e.*,array_remove(array[
    case when id is null then 'missing_run' end,
    case when not coalesce(observed,false) then 'observation' end,
    case when not coalesce(core_ok,false) then 'core_jobs' end,
    case when not coalesce(stripe,false) then 'stripe' end,
    case when not coalesce(preflight,false) then 'preflight' end,
    case when not coalesce(b2b,false) then 'b2b' end,
    case when not coalesce(watch_current,false) then 'stale_snapshot' end,
    case when not coalesce(watch_clear or only_signature,false) then 'watchlist' end,
    case when not coalesce(mailbox,false) then 'mailbox' end,
    case when incidents>0 then 'incidents' end,
    case when overdue>0 then 'tasks' end,
    case when deals>0 then 'deals' end,
    case when not coalesce(monitor @> '{"version":1,"blocked":false,"failed24h":0,"complete24h":true}',false)
      then 'scheduler' end
  ],null) as problems
  from evidence e
)
select jsonb_build_object('version',1,'asOf',now(),'run',id,'state',status,
  'incidents',incidents,'overdue',overdue,'deals',deals,'problems',problems,
  'watchClear',coalesce(watch_clear,false),
  'signed',coalesce(status='passed' and signed_off_at<=now() and nullif(btrim(signed_off_by),'') is not null,false))
from decision
$guard$;
revoke all on function public.get_eddy_release_guard() from public,anon,authenticated;
grant execute on function public.get_eddy_release_guard() to service_role;

-- Enforce again inside the transaction, including callers bypassing Office.
-- The watchlist itself can count missing sign-off, so only activation requires
-- a clear watchlist. Signed status still requires independent named sign-off.
create function automation.eddy_guard_release_change() returns trigger
language plpgsql security invoker set search_path='' as $fn$
declare evidence jsonb;
begin
  evidence:=public.get_eddy_release_guard();
  if not coalesce(evidence @> '{"version":1}' and evidence->'problems'='[]'::jsonb,false) then
    raise exception 'launch_readiness_blocked';
  end if;
  if tg_table_name='final_production_certifications' then
    if tg_op<>'UPDATE' or old.status is distinct from 'ready_for_signoff'
      or evidence->>'state' is distinct from 'ready_for_signoff'
      or evidence->>'run' is distinct from new.id::text
      or new.signed_off_at is null or new.signed_off_at>now() or new.signed_off_at<old.observation_ends_at
      or nullif(btrim(new.signed_off_by),'') is null
      or new.preflight_evidence is distinct from old.preflight_evidence
      or new.latest_checks is distinct from old.latest_checks then
      raise exception 'certification_required';
    end if;
  elsif not coalesce(evidence @> '{"signed":true,"watchClear":true,"state":"passed"}',false) then
    raise exception 'certification_required';
  end if;
  return new;
end;
$fn$;
revoke all on function automation.eddy_guard_release_change() from public,anon,authenticated,service_role;

create trigger eddy_require_current_signoff before insert or update of status
on public.final_production_certifications for each row when (new.status='passed')
execute function automation.eddy_guard_release_change();

create trigger eddy_require_current_release before insert or update of phase
on public.b2b_launch_state for each row
when (new.phase in ('inbound_pilot','proposal_pilot','live','controlled_scale'))
execute function automation.eddy_guard_release_change();

-- Operator-only retirement. No grants to application roles, no automatic restart,
-- no copying prior evidence. Starting a new run still needs the original workflow.
create function automation.eddy_retire_failed_observation(previous_run uuid,reason text)
returns void language plpgsql security invoker set search_path='' as $fn$
begin
  if nullif(btrim(reason),'') is null or length(btrim(reason)) not between 12 and 300 then
    raise exception 'Review reason required';
  end if;
  perform 1 from public.b2b_launch_state where id and phase in ('off','paused','rolled_back') for update;
  if not found then raise exception 'Launch must be inactive'; end if;
  update public.final_production_certifications c set status='failed',completed_at=now(),
    failure_reason='Reviewed by '||current_user||' • '||btrim(reason)
    where c.id=previous_run and c.status='running' and c.observation_ends_at<=now()
      and c.signed_off_at is null and c.latest_checks @> '[{"key":"core_jobs","passed":false}]'
      and not exists(select from public.final_production_certifications newer where newer.started_at>c.started_at);
  if not found then raise exception 'No matching failed observation'; end if;
end;
$fn$;
revoke all on function automation.eddy_retire_failed_observation(uuid,text)
  from public,anon,authenticated,service_role;
