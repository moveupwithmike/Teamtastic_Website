-- Restore the stop check consumed by the deployed nurture worker. This does
-- not enable nurture, release held confirmations, or send any messages.
create or replace function public.lead_nurture_stop_reason(p_lead_id uuid)
returns text
language plpgsql stable security invoker set search_path = ''
as $$
declare
  l public.leads%rowtype;
  p public.prospects%rowtype;
  c public.system_config%rowtype;
begin
  select * into l from public.leads where id = p_lead_id;
  if not found then return 'lead_missing'; end if;

  select * into c from public.system_config where id = true;
  if c.id is null or not c.master_enabled then return 'master_kill_switch'; end if;
  if not c.nurture_enabled then return 'nurture_disabled'; end if;
  if c.outbound_auto_paused then return 'outbound_auto_paused'; end if;

  if not exists (
    select 1 from public.production_record_classification_status
    where record_type = 'lead' and record_id = l.id and classification = 'production'
  ) then return 'non_production_lead'; end if;
  if l.unsubscribed then return 'unsubscribed'; end if;
  if l.status in ('converted', 'suppressed', 'disqualified') then
    return 'lead_' || l.status;
  end if;
  if exists (
    select 1 from public.suppression_list where email_normalized = l.email_normalized
  ) then return 'suppressed'; end if;

  -- Missing CRM linkage or unresolved provenance must not authorize marketing.
  select * into p from public.prospects where id = l.prospect_id;
  if not found then return 'crm_sync_pending'; end if;
  if not exists (
    select 1 from public.production_record_classification_status
    where record_type = 'prospect' and record_id = p.id and classification = 'production'
  ) then return 'non_production_prospect'; end if;
  if p.status in ('replied', 'interested', 'not_interested', 'converted', 'suppressed', 'disqualified') then
    return 'prospect_' || p.status;
  end if;
  -- Inspect the message history as well as the derived status, so an operator
  -- resetting a status cannot restart an abandoned-inquiry drip mid-conversation.
  if exists (
    select 1 from public.messages where prospect_id = p.id and direction = 'inbound'
  ) then return 'replied'; end if;
  if exists (
    select 1 from public.bookings
    where (lead_id = l.id or prospect_id = p.id)
      and (status in ('confirmed', 'completed', 'rescheduled')
        or (status = 'held' and hold_expires_at > now()))
      and created_at >= l.created_at
  ) then return 'booked'; end if;
  if public.lead_has_paid_hosted_event(l.id) then return 'paid_hosted_event'; end if;
  return null;
end
$$;

revoke all on function public.lead_nurture_stop_reason(uuid) from public, anon, authenticated;
grant execute on function public.lead_nurture_stop_reason(uuid) to service_role;
comment on function public.lead_nurture_stop_reason(uuid) is
  'Read-only, fail-closed eligibility check for inbound nurture; NULL only for a production inquiry without engagement, booking, payment or suppression.';
