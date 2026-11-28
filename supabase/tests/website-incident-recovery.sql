-- Website incident/owner-task drill. All failures, incidents and tasks roll back.
begin;
set local role service_role;
do $$
declare token text:=gen_random_uuid()::text; log_id bigint; incident uuid; owner_task uuid; unrelated uuid:=gen_random_uuid();
begin
  insert into public.agent_log(agent_name,action,outcome,error) values('website-recovery-regression','probe','failed',token) returning id into log_id;
  perform public.collect_production_incidents();
  select id into incident from public.production_incidents where source_type='agent_log' and source_id=log_id::text;
  select id into owner_task from public.tasks where source='production_incident' and fingerprint='incident:task:'||incident;
  if incident is null or owner_task is null then raise exception 'Failure did not create an incident and owner task'; end if;
  insert into public.tasks(id,title,source,fingerprint) values(unrelated,'Unrelated rollback task','manual','recovery-qa:'||token);
  update public.production_incidents set status='monitoring' where id=incident;
  if (select status from public.tasks where id=owner_task)<>'open' then raise exception 'Monitoring prematurely closed the task'; end if;
  update public.production_incidents set status='resolved',resolved_at=now(),resolution='Rollback-only recovery drill' where id=incident;
  if (select status from public.tasks where id=owner_task)<>'completed' then raise exception 'Resolved incident left its task open'; end if;
  if (select status from public.tasks where id=unrelated)<>'open' then raise exception 'Resolution changed an unrelated task'; end if;
  insert into public.agent_log(agent_name,action,outcome,error) values('website-recovery-regression','probe','failed',token);
  perform public.collect_production_incidents();
  if (select status from public.production_incidents where id=incident)<>'open' or (select status from public.tasks where id=owner_task)<>'open' then raise exception 'Recurring failure did not reopen its incident and existing task'; end if;
  perform public.collect_production_incidents();
  if (select count(*) from public.tasks where source='production_incident' and fingerprint='incident:task:'||incident)<>1 then raise exception 'Recovery replay duplicated tasks'; end if;
  update public.production_incidents set status='resolved',resolved_at=now(),resolution='Recovered again' where id=incident;
  if (select status from public.tasks where id=owner_task)<>'completed' then raise exception 'Second resolution did not close the task'; end if;
  if exists(select 1 from public.system_config where id=true and (outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled)) then raise exception 'Outbound was enabled'; end if;
end $$;
rollback;
