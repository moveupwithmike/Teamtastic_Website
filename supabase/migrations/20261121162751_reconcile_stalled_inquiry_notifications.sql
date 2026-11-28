-- Preserve the existing scheduler's privilege boundary and webhook secret.
-- A worker may die after the provider accepts mail but before recording it.
-- Never blindly resend such a claim; expose it as owned reconciliation work.
create or replace function public.retry_pending_lead_notifications()
returns void language plpgsql security definer set search_path='' as $$
declare
  function_url text;
  webhook_secret text;
  pending_lead record;
begin
  with stalled as (
    update public.notification_deliveries set status='review_required',
      last_error='Worker stopped during delivery. Check Resend and reconcile before resending.',updated_at=now()
    where status='sending' and updated_at < now()-interval '5 minutes'
    returning *
  )
  insert into public.tasks(prospect_id,title,description,priority,due_at,assigned_to,source,fingerprint)
  select l.prospect_id,'Reconcile inquiry notification: '||l.name,
    'Delivery '||s.id||' ('||s.notification_type||') stopped mid-send. Check Resend before changing review_required to sent or pending.',
    'high',now(),'michael','notification_reconciliation:'||s.id,'notification-reconciliation:'||s.id
  from stalled s join public.leads l on l.id=s.lead_id
  on conflict(fingerprint) where fingerprint is not null do nothing;

  select decrypted_secret into function_url from vault.decrypted_secrets
    where name='lead_notification_function_url' limit 1;
  select decrypted_secret into webhook_secret from vault.decrypted_secrets
    where name='lead_notification_webhook_secret' limit 1;
  if function_url is null or webhook_secret is null then return; end if;
  for pending_lead in
    select distinct l.id from public.leads l join public.notification_deliveries d on d.lead_id=l.id
    where d.status in ('pending','failed') and d.attempts<5 and l.created_at>now()-interval '7 days'
    limit 100
  loop
    perform net.http_post(url:=function_url,
      headers:=jsonb_build_object('Content-Type','application/json','x-webhook-secret',webhook_secret),
      body:=jsonb_build_object('lead_id',pending_lead.id));
  end loop;
end
$$;
revoke all on function public.retry_pending_lead_notifications() from public,anon,authenticated;
