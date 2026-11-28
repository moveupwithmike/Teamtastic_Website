begin;
do $$declare h text;before_queue bigint;reply jsonb;begin
 select md5(to_jsonb(s)::text) into h from public.system_config s where id=true;
 if (select advertising_safety_monitor_enabled from public.system_config where id=true) then raise exception 'test requires safety monitor Off';end if;
 if not exists(select 1 from cron.job where jobname='website-advertising-safety' and not active and schedule='*/5 * * * *') then raise exception 'disabled schedule missing';end if;
 select count(*) into before_queue from net.http_request_queue where url like '%enforce-advertising-safety';
 reply:=automation.trigger_website_advertising_safety();
 if reply->>'reason'<>'safety_monitor_disabled' or (reply->>'queued')::boolean then raise exception 'Off gate failed';end if;
 if before_queue<>(select count(*) from net.http_request_queue where url like '%enforce-advertising-safety') then raise exception 'external request while Off';end if;
 if h<>(select md5(to_jsonb(s)::text) from public.system_config s where id=true) then raise exception 'controls changed';end if;
 if has_function_privilege('anon','automation.trigger_website_advertising_safety()','execute') or has_function_privilege('authenticated','automation.trigger_website_advertising_safety()','execute') then raise exception 'public trigger access';end if;
end $$;
select 'PASS: disabled job, Off gate, no request, unchanged controls and private trigger' result;
rollback;
