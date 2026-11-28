-- Website review/health routines only. All fixtures, logs and queue work roll back.
-- No outbound switch is enabled and no external provider is called.
begin;
set local role service_role;
do $$
declare
  result jsonb;
  token text := gen_random_uuid()::text;
  incident_id uuid;
  log_id bigint;
  signature text;
begin
  if exists(select 1 from public.system_config where id=true and
    (outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled)) then
    raise exception 'This regression requires outbound to remain off';
  end if;
  result := public.prepare_growth_experiment_queue();
  if result->>'prepared' is distinct from 'true' or result->>'automatic_changes' is distinct from 'false' then raise exception 'Experiment review queue did not prepare safely'; end if;
  result := public.prepare_distribution_queue(date '2099-04-01');
  if result->>'prepared' is distinct from 'true' or result->>'automatic_publishing' is distinct from 'false' then raise exception 'Distribution review queue did not prepare safely'; end if;
  result := public.prepare_distribution_queue(date '2099-04-01');
  if (result->>'drafts_created')::integer is distinct from 0 then raise exception 'Review queue refresh duplicated drafts'; end if;
  result := public.prepare_daily_growth_agenda(date '2099-04-01');
  if result->>'prepared' is distinct from 'true' then raise exception 'Owner daily agenda did not refresh'; end if;
  if (select jsonb_array_length(items)>15 from public.daily_growth_agendas where agenda_date=date '2099-04-01') then raise exception 'Daily agenda exceeded its review limit'; end if;
  result := public.escalate_holiday_sla();
  if result->>'open_escalations' is null then raise exception 'Holiday response review did not complete'; end if;
  insert into public.agent_log(agent_name,action,outcome,error)
  values('website-review-regression','health_probe','failed',token) returning id into log_id;
  result := public.collect_production_incidents();
  select id into incident_id from public.production_incidents where source_type='agent_log' and source_id=log_id::text;
  if incident_id is null then raise exception 'Website failure did not become an incident'; end if;
  perform public.collect_production_incidents();
  if (select count(*) from public.tasks where source='production_incident' and fingerprint='incident:task:'||incident_id)<>1 then raise exception 'Incident task missing or duplicated'; end if;
  foreach signature in array array[
    'automation.collect_production_incidents()', 'automation.escalate_holiday_sla()',
    'automation.prepare_daily_growth_agenda(date)', 'automation.prepare_distribution_queue(date)',
    'automation.prepare_growth_experiment_queue()',
    'automation.upsert_incident(text,text,text,text,text,text,text,uuid,uuid,jsonb)'
  ] loop
    if has_function_privilege('anon',signature,'execute') or has_function_privilege('authenticated',signature,'execute') then raise exception 'Browser role can invoke %',signature; end if;
  end loop;
  if exists(select 1 from public.system_config where id=true and
    (outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled)) then
    raise exception 'Review routines changed outbound controls';
  end if;
end $$;
rollback;
