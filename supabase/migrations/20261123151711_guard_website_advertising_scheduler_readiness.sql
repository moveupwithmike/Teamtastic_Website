-- Website only. Records dispatch IDs, never credentials. Leaves the job inactive.
create table automation.website_advertising_safety_dispatches (
 request_id bigint primary key,
 queued_at timestamptz not null default clock_timestamp()
);
alter table automation.website_advertising_safety_dispatches enable row level security;
revoke all on automation.website_advertising_safety_dispatches from public, anon, authenticated, service_role;

create or replace function automation.trigger_website_advertising_safety()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare enabled boolean; webhook text; request_id bigint;
begin
 select advertising_safety_monitor_enabled into enabled from public.system_config where id=true;
 if not coalesce(enabled,false) then return jsonb_build_object('queued',false,'reason','safety_monitor_disabled'); end if;
 select decrypted_secret into webhook from vault.decrypted_secrets where name='advertising_safety_webhook_secret' limit 1;
 if webhook is null or length(webhook)<32 then raise exception 'advertising_safety_webhook_missing';end if;
 select net.http_post(url:='https://cutcpkegxwhnafrvfbcd.supabase.co/functions/v1/enforce-advertising-safety',headers:=jsonb_build_object('Content-Type','application/json','x-webhook-secret',webhook),body:='{}'::jsonb,timeout_milliseconds:=60000) into request_id;
 insert into automation.website_advertising_safety_dispatches(request_id) values(request_id);
 delete from automation.website_advertising_safety_dispatches where queued_at<clock_timestamp()-interval '7 days';
 return jsonb_build_object('queued',true,'request_id',request_id);
end $$;
revoke all on function automation.trigger_website_advertising_safety() from public,anon,authenticated,service_role;

-- Narrow service-only read: the server needs cron/Vault/HTTP metadata but must
-- not receive secrets or access arbitrary private tables. No input or mutation.
create function public.website_advertising_safety_readiness()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare job cron.job%rowtype; run cron.job_run_details%rowtype;
 dispatch automation.website_advertising_safety_dispatches%rowtype;
 reply net._http_response%rowtype; payload jsonb;
begin
 select * into job from cron.job where jobname='website-advertising-safety';
 if not found or not job.active then return jsonb_build_object('ready',false,'reason','schedule_inactive');end if;
 if job.schedule<>'*/5 * * * *' or job.command<>'select automation.trigger_website_advertising_safety();'
    or job.username<>'postgres' or job.database<>current_database() then
  return jsonb_build_object('ready',false,'reason','schedule_mismatch');end if;
 if not exists(select 1 from vault.decrypted_secrets where name='advertising_safety_webhook_secret' and length(decrypted_secret)>=32) then
  return jsonb_build_object('ready',false,'reason','authentication_missing');end if;
 select * into run from cron.job_run_details where jobid=job.jobid order by runid desc limit 1;
 if not found or run.status is distinct from 'succeeded' or run.end_time is null
   or run.end_time<now()-interval '8 minutes' or run.end_time>now() then
  return jsonb_build_object('ready',false,'reason','schedule_run_unhealthy');end if;
 select * into dispatch from automation.website_advertising_safety_dispatches order by queued_at desc,request_id desc limit 1;
 if not found or dispatch.queued_at<now()-interval '8 minutes' or dispatch.queued_at>now() then
  return jsonb_build_object('ready',false,'reason','worker_response_missing');end if;
 select * into reply from net._http_response where id=dispatch.request_id;
 if not found or reply.status_code is distinct from 200 or coalesce(reply.timed_out,true) or reply.error_msg is not null then
  return jsonb_build_object('ready',false,'reason','worker_response_failed');end if;
 begin payload:=reply.content::jsonb;
 exception when invalid_text_representation then return jsonb_build_object('ready',false,'reason','worker_response_invalid');end;
 if payload->'checked' is distinct from 'true'::jsonb or jsonb_typeof(payload->'outcomes') is distinct from 'object' then
  return jsonb_build_object('ready',false,'reason','worker_response_invalid');end if;
 -- HTTP 200 alone is not proof of a completed safety pass.
 if exists(select 1 from jsonb_each_text(payload->'outcomes') x where x.value not in
 ('within_limits','paused_invalid_safety_bounds','paused_tracking_failed','paused_end_of_day','paused_daily_cap','paused_master_switch')) then
  return jsonb_build_object('ready',false,'reason','worker_response_invalid');end if;
 return jsonb_build_object('ready',true,'reason','recent_scheduled_safety_check','checked_at',dispatch.queued_at);
end $$;
revoke all on function public.website_advertising_safety_readiness() from public,anon,authenticated;
grant execute on function public.website_advertising_safety_readiness() to service_role;
