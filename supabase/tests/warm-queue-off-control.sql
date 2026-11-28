begin;
create temp table qa_warm_before as select
 md5((select to_jsonb(c)::text from public.system_config c where id=true)) controls,
 (select count(*) from public.warm_relationship_signals) signals,
 (select count(*) from public.tasks where source like 'warm_relationship:%') tasks;
set local role service_role;
do $$declare r jsonb;begin
 if(select warm_relationship_signals_enabled from public.system_config where id=true) then raise exception 'This test requires warm signals to remain off';end if;
 if has_function_privilege('anon','public.queue_closed_lost_reactivations()','execute') or has_function_privilege('authenticated','public.queue_closed_lost_reactivations()','execute') then raise exception 'Browser queue access';end if;
 r:=public.queue_closed_lost_reactivations();if r->>'reason'<>'warm_relationship_signals_disabled' or r->>'queued'<>'0' then raise exception 'Off control failed: %',r;end if;
 r:=public.queue_closed_lost_reactivations();if r->>'queued'<>'0' then raise exception 'Repeated off queue request created work';end if;
end $$;
reset role;
do $$begin
 if not exists(select 1 from qa_warm_before b where b.controls=(select md5(to_jsonb(c)::text) from public.system_config c where id=true) and b.signals=(select count(*) from public.warm_relationship_signals) and b.tasks=(select count(*) from public.tasks where source like 'warm_relationship:%')) then raise exception 'Controls/signals/tasks changed';end if;
end $$;
rollback;
select 'PASS: service-only queue access, two real disabled queue calls, unchanged controls, no new signals or tasks; transaction rolled back' evidence;
