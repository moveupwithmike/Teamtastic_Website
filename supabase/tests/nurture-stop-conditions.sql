-- Run against the reconciled schema. All fixtures/configuration roll back;
-- trigger-queued HTTP requests cannot leave this uncommitted transaction.
begin;
set local role service_role;
do $$
declare
  l uuid := gen_random_uuid();
  p uuid;
  b uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid();
  token text := gen_random_uuid()::text;
  address text;
  reason text;
begin
  if has_function_privilege('anon', 'public.lead_nurture_stop_reason(uuid)', 'execute')
    or has_function_privilege('authenticated', 'public.lead_nurture_stop_reason(uuid)', 'execute') then
    raise exception 'Nurture stop check is accessible to browser roles';
  end if;
  address := 'nurture-' || token || '@example.invalid';
  insert into public.leads(id, submission_id, name, email, email_normalized, lead_source, context, created_at)
    values(l, gen_random_uuid(), 'Nurture regression QA', address, address, 'event_quiz', '{}', now() - interval '2 days');
  p := public.sync_inbound_lead(l);
  update public.system_config set master_enabled = true, nurture_enabled = true, outbound_auto_paused = false where id = true;
  if public.lead_nurture_stop_reason(l) is not null then raise exception 'Fresh inquiry incorrectly blocked: %', public.lead_nurture_stop_reason(l); end if;
  if public.lead_nurture_stop_reason(gen_random_uuid()) <> 'lead_missing' then raise exception 'Missing inquiry not stopped'; end if;

  update public.system_config set nurture_enabled = false where id = true;
  if public.lead_nurture_stop_reason(l) <> 'nurture_disabled' then raise exception 'Disabled nurture not stopped'; end if;
  update public.system_config set nurture_enabled = true, master_enabled = false where id = true;
  if public.lead_nurture_stop_reason(l) <> 'master_kill_switch' then raise exception 'Master pause not honored'; end if;
  update public.system_config set master_enabled = true, outbound_auto_paused = true where id = true;
  if public.lead_nurture_stop_reason(l) <> 'outbound_auto_paused' then raise exception 'Deliverability pause not honored'; end if;
  update public.system_config set outbound_auto_paused = false where id = true;

  update public.leads set unsubscribed = true where id = l;
  if public.lead_nurture_stop_reason(l) <> 'unsubscribed' then raise exception 'Legacy opt-out not stopped'; end if;
  update public.leads set unsubscribed = false, status = 'converted' where id = l;
  if public.lead_nurture_stop_reason(l) <> 'lead_converted' then raise exception 'Conversion not stopped'; end if;
  update public.leads set status = 'new', prospect_id = null where id = l;
  if public.lead_nurture_stop_reason(l) <> 'crm_sync_pending' then raise exception 'Missing CRM linkage allowed'; end if;
  update public.leads set prospect_id = p, context = '{"synthetic_test":true}' where id = l;
  if public.lead_nurture_stop_reason(l) <> 'non_production_lead' then raise exception 'Synthetic inquiry allowed'; end if;
  update public.leads set context = '{}' where id = l;
  update public.prospects set metadata = '{"synthetic_test":true}' where id = p;
  if public.lead_nurture_stop_reason(l) <> 'non_production_prospect' then raise exception 'Synthetic prospect allowed'; end if;
  update public.prospects set metadata = '{}' where id = p;

  insert into public.stripe_events(id, stripe_event_id, stripe_session_id, lead_id, submission_id,
    customer_email, amount_total, currency, payment_status, checkout_mode, product_key, paid_at, matched, alert_status, livemode)
  select receipt, 'evt_nurture_' || token, 'cs_nurture_' || token, l, submission_id,
    address, 20000, 'usd', 'paid', 'payment', 'hosted_event_deposit', now(), true, 'sent', true
  from public.leads where id = l;
  -- Even a stale derived CRM status must not restart nurture after payment.
  update public.leads set status = 'new' where id = l;
  update public.prospects set status = 'new' where id = p;
  if public.lead_nurture_stop_reason(l) <> 'paid_hosted_event' then raise exception 'Paid receipt did not stop nurture'; end if;
  update public.stripe_events set payment_status = 'unpaid' where id = receipt;
  if public.lead_nurture_stop_reason(l) is not null then raise exception 'Unpaid checkout counted as paid'; end if;

  insert into public.bookings(id, booking_type_id, lead_id, prospect_id, name, email, visitor_timezone, starts_at, ends_at, blocked_starts_at, blocked_ends_at, status, hold_expires_at, manage_token_hash)
  select b, id, l, p, 'Nurture booking QA', address, 'America/New_York', now() + interval '3 days', now() + interval '3 days 15 minutes', now() + interval '3 days', now() + interval '3 days 15 minutes', 'held', now() - interval '1 minute', token
  from public.booking_types limit 1;
  if not found then raise exception 'No booking type for regression fixture'; end if;
  if public.lead_nurture_stop_reason(l) is not null then raise exception 'Expired hold blocks nurture'; end if;
  update public.bookings set hold_expires_at = now() + interval '5 minutes' where id = b;
  if public.lead_nurture_stop_reason(l) <> 'booked' then raise exception 'Active hold not stopped'; end if;
  update public.bookings set status = 'cancelled' where id = b;

  insert into public.messages(prospect_id, direction, message_type, provider, provider_message_id, from_address, status, classification, received_at)
  values(p, 'inbound', 'inbound_reply', 'gmail', 'nurture-test:' || token, address, 'received', 'question', now());
  update public.prospects set status = 'new' where id = p;
  if public.lead_nurture_stop_reason(l) <> 'replied' then raise exception 'Reply history did not stop nurture after status reset'; end if;

  insert into public.suppression_list(email, reason, source) values(address, 'unsubscribe', 'nurture-regression');
  if public.lead_nurture_stop_reason(l) <> 'suppressed' then raise exception 'Suppression not stopped'; end if;
end
$$;
rollback;
