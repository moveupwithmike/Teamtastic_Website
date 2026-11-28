-- Prepared only: no advertising switch or scheduled execution is enabled.
create function automation.trigger_website_advertising_safety()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare enabled boolean; webhook text; request_id bigint;
begin
 select advertising_safety_monitor_enabled into enabled from public.system_config where id=true;
 if not coalesce(enabled,false) then return jsonb_build_object('queued',false,'reason','safety_monitor_disabled'); end if;
 select decrypted_secret into webhook from vault.decrypted_secrets where name='advertising_safety_webhook_secret' limit 1;
 if webhook is null or length(webhook)<32 then raise exception 'advertising_safety_webhook_missing';end if;
 -- Master/platform Off is deliberately handled by the worker as a reason to
 -- pause a mapped active campaign; it must not suppress the safety check.
 select net.http_post(url:='https://cutcpkegxwhnafrvfbcd.supabase.co/functions/v1/enforce-advertising-safety',headers:=jsonb_build_object('Content-Type','application/json','x-webhook-secret',webhook),body:='{}'::jsonb,timeout_milliseconds:=60000) into request_id;
 return jsonb_build_object('queued',true,'request_id',request_id);
end $$;
revoke all on function automation.trigger_website_advertising_safety() from public,anon,authenticated;
do $$declare job_id bigint;begin
 select cron.schedule('website-advertising-safety','*/5 * * * *','select automation.trigger_website_advertising_safety();') into job_id;
 perform cron.alter_job(job_id,active:=false);
end $$;
