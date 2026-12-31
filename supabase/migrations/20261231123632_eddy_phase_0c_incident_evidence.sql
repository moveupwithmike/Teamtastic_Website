-- Keep historical counters and the existing incident-to-task status trigger.
-- Record one durable observation per actual scheduler failure. No job commands or payloads.
set local lock_timeout = '3s';
create table automation.eddy_failed_runs (
  job_id bigint not null, run_id bigint not null, failed_at timestamptz not null,
  primary key(job_id,run_id)
);
alter table automation.eddy_failed_runs enable row level security;
revoke all on automation.eddy_failed_runs from public,anon,authenticated,service_role;
grant select,insert on automation.eddy_failed_runs to service_role;

-- A repeated poll is not a new failure. A later success is evidence of scheduler
-- health only. It must not resolve a business or delivery failure automatically.
create function automation.eddy_collect_failed_runs()
returns integer language plpgsql set search_path='' as $$
declare r record; observed integer:=0; prior public.production_incidents%rowtype; target uuid;
begin
  for r in
    select j.jobname,d.jobid,d.runid,coalesce(d.end_time,d.start_time) failed_at
    from cron.job_run_details d join cron.job j on j.jobid=d.jobid
    where d.status='failed' and d.start_time>=now()-interval '2 hours'
      and not exists (select from automation.eddy_failed_runs f where f.job_id=d.jobid and f.run_id=d.runid)
    order by d.jobid, coalesce(d.end_time,d.start_time), d.runid
  loop
    insert into automation.eddy_failed_runs values(r.jobid,r.runid,r.failed_at) on conflict do nothing;
    if not found then continue; end if;
    select * into prior from public.production_incidents where fingerprint='cron:'||r.jobid for update;
    if prior.resolved_at>=r.failed_at
      or (prior.id is not null and not (prior.metadata ? 'last_failed_run') and prior.last_seen_at>=r.failed_at)
      then continue; end if;
    target:=automation.upsert_incident('cron:'||r.jobid,'scheduled_job','high',
      'Scheduled job failed: '||r.jobname,'Check the scheduler log and verify downstream work.',
      'cron_job',r.jobid::text,null,null,jsonb_build_object(
        'jobname',r.jobname,'end_time',r.failed_at,'last_failed_run',r.runid,
        'first_failure_at',case when prior.status='resolved' then r.failed_at
          else coalesce((prior.metadata->>'first_failure_at')::timestamptz,prior.first_seen_at,r.failed_at) end,
        'last_failure_at',r.failed_at,'scheduler_recovered_at',null));
    observed:=observed+1;
  end loop;
  -- Capture first success after a failure once, including for legacy incidents.
  with recovery as (
    select i.id,min(d.end_time) at_time from public.production_incidents i
    join cron.job_run_details d on d.jobid::text=i.source_id and d.status='succeeded'
      and d.start_time>coalesce((i.metadata->>'last_failure_at')::timestamptz,
        (i.metadata->>'end_time')::timestamptz,i.last_seen_at)
    where i.source_type='cron_job' and i.status<>'resolved' and i.metadata->>'scheduler_recovered_at' is null
    group by i.id
  )
  update public.production_incidents i set metadata=i.metadata||jsonb_build_object('scheduler_recovered_at',rec.at_time),
    updated_at=now() from recovery rec where rec.id=i.id and rec.at_time is not null and i.status<>'resolved'
      and i.metadata->>'scheduler_recovered_at' is null;
  return observed;
end $$;
revoke all on function automation.eddy_collect_failed_runs() from public,anon,authenticated;
grant execute on function automation.eddy_collect_failed_runs() to service_role;

CREATE OR REPLACE FUNCTION automation.collect_production_incidents()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r record;v_created integer:=0;v_resolved integer:=0;v_step integer:=0;v_id uuid;
  v_agent_log_cursor bigint;v_agent_log_max_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('eddy.incidents.collect',0));
  for r in select * from public.notification_deliveries where status='failed' and updated_at>=now()-interval '7 days' loop v_id:=automation.upsert_incident('notification:'||r.id,'lead_notification',case when r.attempts>=3 then 'critical' else 'high' end,'Lead notification delivery failed',coalesce(r.last_error,'Notification provider returned a failure.'),'notification_delivery',r.id::text,null,r.lead_id,jsonb_build_object('attempts',r.attempts,'notification_type',r.notification_type));v_created:=v_created+1;end loop;
  for r in select * from public.stripe_events where (lifecycle_status='failed' or alert_status='failed') and coalesce(lifecycle_processed_at,created_at)>=now()-interval '30 days' loop v_id:=automation.upsert_incident('stripe:'||r.id,'stripe','critical','Stripe payment processing requires reconciliation',coalesce(r.lifecycle_error,r.alert_error,'Stripe processing failed.'),'stripe_event',r.id::text,null,r.lead_id,jsonb_build_object('lifecycle_status',r.lifecycle_status,'alert_status',r.alert_status,'stripe_event_id',r.stripe_event_id));v_created:=v_created+1;end loop;
  for r in select * from public.payment_requests where status='mismatch' loop v_id:=automation.upsert_incident('payment-request:'||r.id,'stripe','critical','Payment request mismatch','The paid amount or Stripe session does not match the recorded payment request.','payment_request',r.id::text,null,r.lead_id,jsonb_build_object('status',r.status));v_created:=v_created+1;end loop;

  select coalesce(incident_monitor_agent_log_cursor,0) into v_agent_log_cursor from public.system_config where id=true;
  v_agent_log_max_id:=v_agent_log_cursor;
  for r in select * from public.agent_log where outcome in('failed','escalated') and id>v_agent_log_cursor loop
    v_id:=automation.upsert_incident('agent:'||r.agent_name||':'||r.action||':'||coalesce(left(r.error,120),r.outcome),'automation',case when r.outcome='failed' then 'high' else 'medium' end,r.agent_name||': '||replace(r.action,'_',' '),coalesce(r.error,r.decision->>'reason','Automation requires review.'),'agent_log',r.id::text,r.prospect_id,null,jsonb_build_object('outcome',r.outcome));
    v_created:=v_created+1;
    if r.id>v_agent_log_max_id then v_agent_log_max_id:=r.id;end if;
  end loop;
  if v_agent_log_max_id>v_agent_log_cursor then
    update public.system_config set incident_monitor_agent_log_cursor=v_agent_log_max_id where id=true;
  end if;

  v_created:=v_created+automation.eddy_collect_failed_runs();
  select * into r from public.conversion_health_runs order by started_at desc limit 1;if r.id is not null and r.status<>'healthy' then v_id:=automation.upsert_incident('conversion-health','conversion_health','critical','Holiday conversion pages are unhealthy',coalesce(r.error,r.checks_failed||' conversion checks failed.'),'conversion_health_run',r.id::text,null,null,jsonb_build_object('status',r.status,'checks_failed',r.checks_failed));v_created:=v_created+1;end if;
  update public.production_incidents i set status='resolved',resolved_at=now(),resolution='Resolved automatically after the notification was delivered.',updated_at=now() where i.status<>'resolved' and i.source_type='notification_delivery' and exists(select 1 from public.notification_deliveries d where d.id::text=i.source_id and d.status='sent');get diagnostics v_resolved=row_count;
  update public.production_incidents i set status='resolved',resolved_at=now(),resolution='Resolved automatically after payment reconciliation.',updated_at=now() where i.status<>'resolved' and i.source_type='stripe_event' and exists(select 1 from public.stripe_events s where s.id::text=i.source_id and s.lifecycle_status<>'failed' and s.alert_status<>'failed');get diagnostics v_step=row_count;v_resolved:=v_resolved+v_step;
  if r.id is not null and r.status='healthy' then update public.production_incidents set status='resolved',resolved_at=now(),resolution='Resolved automatically after a healthy conversion audit.',updated_at=now() where fingerprint='conversion-health' and status<>'resolved';get diagnostics v_step=row_count;v_resolved:=v_resolved+v_step;end if;
  insert into public.tasks(title,description,priority,due_at,source,fingerprint) select 'Production incident: '||title,coalesce(description,'Open the Production Incident Center.'),case when severity='critical' then 'urgent' else 'high' end,now(),'production_incident','incident:task:'||id from public.production_incidents where status='open' and severity in('critical','high') on conflict(fingerprint) where fingerprint is not null do nothing;
  return jsonb_build_object('observed_failures',v_created,'resolved',v_resolved,'open_incidents',(select count(*) from public.production_incidents where status<>'resolved'),'critical_open',(select count(*) from public.production_incidents where status<>'resolved' and severity='critical'));
end;$function$
;

CREATE OR REPLACE FUNCTION automation.collect_live_event_incidents()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  v_opened integer := 0;
  v_resolved integer := 0;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('eddy.incidents.live',0));
  for r in
    with conditions as (
      select event_id, 'reconnect'::text kind, count(*)::integer failures,max(id) metric_id,max(observed_at) latest
      from public.live_event_metrics
      where metric_name = 'realtime_reconnect_exhausted'
        and observed_at >= now() - interval '10 minutes'
      group by event_id having count(*) >= 3
      union all
      select event_id, 'conflict', count(*)::integer,max(id),max(observed_at)
      from public.live_event_metrics
      where metric_name = 'rpc_conflict'
        and observed_at >= now() - interval '5 minutes'
      group by event_id having count(*) >= 5
      union all
      select event_id, 'rejected_mutation', count(*)::integer,max(id),max(observed_at)
      from public.live_event_metrics
      where metric_name in ('rpc_authorization_failure', 'rpc_retry_exhausted')
        and observed_at >= now() - interval '5 minutes'
      group by event_id having count(*) >= 3
    ) select * from conditions
  loop
    -- Only fresh evidence can reopen a resolved incident. Sliding the
    -- time window over the same samples must not change its task or counter.
    if exists (
      select from public.production_incidents i
      where i.fingerprint='live-event:'||r.event_id||':'||r.kind
        and (i.resolved_at>=r.latest or (i.metadata->>'latest_metric_id')::bigint>=r.metric_id
          or (i.metadata->>'latest_metric_id' is null and i.last_seen_at>=r.latest))
    ) then continue; end if;
    v_id := automation.upsert_incident(
      'live-event:' || r.event_id || ':' || r.kind,
      'live_event',
      case when r.kind = 'rejected_mutation' then 'critical' else 'high' end,
      case r.kind
        when 'reconnect' then 'Live event clients are not reconnecting'
        when 'conflict' then 'Live event mutation conflicts are spiking'
        else 'Live event mutations are being rejected'
      end,
      'Event ' || r.event_id || ' crossed the ' || replace(r.kind, '_', ' ') || ' alert threshold.',
      'live_event_metrics', r.event_id::text, null, null,
      jsonb_build_object('event_id', r.event_id, 'condition', r.kind, 'failures', r.failures,
        'latest_metric_id',r.metric_id,'latest_metric_at',r.latest)
    );
    v_opened := v_opened + 1;
  end loop;

  update public.production_incidents i
  set status = 'resolved', resolved_at = now(), updated_at = now(),
      resolution = 'Resolved automatically after the live-event signal returned below threshold.'
  where i.source_type = 'live_event_metrics'
    and i.status <> 'resolved'
    and not exists (
      select 1 from public.live_event_metrics m
      where m.event_id::text = i.source_id
        and m.observed_at >= now() - interval '10 minutes'
        and (
          (i.fingerprint like '%:reconnect' and m.metric_name = 'realtime_reconnect_exhausted') or
          (i.fingerprint like '%:conflict' and m.metric_name = 'rpc_conflict') or
          (i.fingerprint like '%:rejected_mutation' and m.metric_name in ('rpc_authorization_failure', 'rpc_retry_exhausted'))
        )
    );
  get diagnostics v_resolved = row_count;

  return jsonb_build_object('opened_or_updated', v_opened, 'resolved', v_resolved);
end;
$function$
;

-- Lock the reviewed version and commit the disposition, task sync and dated note together.
create function public.eddy_record_incident_review(p_id uuid,p_expected timestamptz,p_status text,
  p_owner text,p_note text,p_actor text)
returns jsonb language plpgsql set search_path='' as $$
declare prior public.production_incidents%rowtype; stamp timestamptz:=clock_timestamp();
begin
  if p_status is null or p_status not in ('acknowledged','monitoring','resolved')
    or nullif(trim(p_note),'') is null or nullif(trim(p_actor),'') is null
    or nullif(trim(p_owner),'') is null or length(p_note)>4000 then
    raise exception 'Invalid incident review';
  end if;
  select * into strict prior from public.production_incidents where id=p_id for update;
  if p_expected is null or prior.updated_at is distinct from p_expected or prior.status='resolved' then
    raise exception 'Incident changed. Reload before reviewing.';
  end if;
  update public.production_incidents set status=p_status,owner=p_owner,updated_at=stamp,
    acknowledged_at=case when p_status='acknowledged' then stamp else acknowledged_at end,
    resolution=case when p_status='resolved' then p_note end,
    resolved_at=case when p_status='resolved' then stamp end where id=p_id;
  insert into public.production_incident_updates(incident_id,update_type,note,actor,created_at)
    values(p_id,case when p_status in ('resolved','monitoring') then p_status
      when prior.status='open' then 'acknowledged' else 'recovery_attempt' end,p_note,p_actor,stamp);
  return jsonb_build_object('updated',true,'prospect_id',prior.prospect_id);
end $$;
revoke execute on function public.eddy_record_incident_review(uuid,timestamptz,text,text,text,text) from public,anon,authenticated;
grant execute on function public.eddy_record_incident_review(uuid,timestamptz,text,text,text,text) to service_role;
