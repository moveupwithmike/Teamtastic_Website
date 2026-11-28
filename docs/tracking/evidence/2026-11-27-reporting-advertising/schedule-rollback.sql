begin;
-- Restore only the missing read-only report refresh. No messaging/ad-write job is enabled.
create or replace function automation.trigger_marketing_performance_sync()
returns bigint language plpgsql security invoker set search_path='' as $$
declare function_url text; webhook_secret text; request_id bigint;
begin
 if not exists(select 1 from public.system_config where id=true and master_enabled and marketing_reporting_sync_enabled) then return null; end if;
 select decrypted_secret into function_url from vault.decrypted_secrets where name='marketing_performance_sync_function_url' limit 1;
 select decrypted_secret into webhook_secret from vault.decrypted_secrets where name='marketing_performance_sync_webhook_secret' limit 1;
 if function_url is distinct from 'https://cutcpkegxwhnafrvfbcd.supabase.co/functions/v1/sync-marketing-performance' or coalesce(webhook_secret,'')='' then raise exception 'marketing_reporting_configuration_missing'; end if;
 select net.http_post(url:=function_url,headers:=jsonb_build_object('Content-Type','application/json','x-webhook-secret',webhook_secret),body:='{}'::jsonb,timeout_milliseconds:=60000) into request_id;
 return request_id;
end $$;
revoke all on function automation.trigger_marketing_performance_sync() from public,anon,authenticated,service_role;
-- The existing daily report runs at 12:30 UTC. Search Console owns its own 12:00 collector.
select cron.schedule('sync-marketing-performance','5 12 * * *','select automation.trigger_marketing_performance_sync();');

do $$ begin
 if not exists(select 1 from cron.job where jobname='sync-marketing-performance' and active and schedule='5 12 * * *') then raise exception 'reporting schedule missing'; end if;
 if has_function_privilege('anon','automation.trigger_marketing_performance_sync()','execute') or has_function_privilege('authenticated','automation.trigger_marketing_performance_sync()','execute') or has_function_privilege('service_role','automation.trigger_marketing_performance_sync()','execute') then raise exception 'trigger access too broad'; end if;
 if (select active from cron.job where jobname='website-advertising-safety') then raise exception 'ad safety must stay inactive'; end if;
 if (select md5(jsonb_agg(to_jsonb(s) order by id)::text) from public.system_config s)<>'23b51ca78390989a6b4688d82044e10d' then raise exception 'controls changed'; end if;
end $$;rollback;
select 'PASS: private read-only reporting schedule restored in rollback; ad safety inactive and controls unchanged' as evidence;
