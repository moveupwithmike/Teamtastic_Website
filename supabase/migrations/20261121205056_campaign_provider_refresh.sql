-- Refresh provider authentication without searching, enriching, mailing or charging.
create function public.queue_sales_provider_check()
returns bigint language plpgsql security invoker set search_path='' as $$
declare secret text; request_id bigint;
begin
  select decrypted_secret into secret from vault.decrypted_secrets
    where name='phase3_apollo_discovery_webhook_secret' limit 1;
  if secret is null then raise exception 'Provider diagnostic authority unavailable'; end if;
  select net.http_post(url:='https://cutcpkegxwhnafrvfbcd.supabase.co/functions/v1/check-sales-readiness',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||secret),
    body:='{}'::jsonb,timeout_milliseconds:=60000) into request_id;
  return request_id;
end $$;
revoke all on function public.queue_sales_provider_check() from public,anon,authenticated;
grant execute on function public.queue_sales_provider_check() to service_role;
select cron.schedule('sales-provider-readiness','35 * * * *',$job$select public.queue_sales_provider_check();$job$);

-- A worker claims one message; a disabled send cannot strand the rest of a batch.
do $$ declare def text; begin
  select pg_get_functiondef('public.claim_campaign_outreach()'::regprocedure) into def;
  def:=replace(def,'for update of d skip locked limit 5','for update of d skip locked limit 1');
  execute def;
end $$;

-- Unknown delivery after a crashed worker requires reconciliation, never blind resend.
create function automation.hold_stale_campaign_sends()
returns integer language plpgsql security invoker set search_path='' as $$
declare d record; held integer:=0;
begin
  for d in select id,prospect_id from public.outreach_drafts
    where status='sending' and updated_at<now()-interval '30 minutes' for update skip locked loop
    update public.outreach_drafts set status='failed',send_error='Delivery status uncertain. Reconcile Resend and the send ledger before approving any retry.' where id=d.id;
    insert into public.tasks(prospect_id,title,description,priority,source)
      values(d.prospect_id,'Reconcile held outreach delivery','Check Resend and the email-send ledger for draft '||d.id::text||'. Do not resend until the original outcome is known.','high','campaign-send-review:'||d.id::text);
    held:=held+1;
  end loop;
  return held;
end $$;
revoke all on function automation.hold_stale_campaign_sends() from public,anon,authenticated;
select cron.schedule('campaign-send-reconciliation','*/15 * * * *',$job$select automation.hold_stale_campaign_sends();$job$);

alter table public.final_certification_attestations drop constraint final_certification_attestations_evidence_key_check;
alter table public.final_certification_attestations add constraint final_certification_attestations_evidence_key_check
  check(evidence_key in ('cross_browser_forms_verified','email_auth_inbox_verified','hosted_delivery_reviewed'));
