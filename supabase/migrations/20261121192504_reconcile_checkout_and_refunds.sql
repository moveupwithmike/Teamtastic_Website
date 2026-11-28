-- Reconcile only the Website payment contract; preserve Games event authority.
alter table public.stripe_events add column if not exists stripe_payment_intent_id text;
alter table public.stripe_events add column if not exists livemode boolean not null default true;
create index if not exists stripe_events_payment_intent_idx on public.stripe_events(stripe_payment_intent_id) where stripe_payment_intent_id is not null;
alter table public.deal_payments drop constraint deal_payments_payment_kind_check;
alter table public.deal_payments add constraint deal_payments_payment_kind_check check(payment_kind in ('deposit','balance','full_payment','other'));
alter table public.deals add column if not exists amount_refunded numeric(12,2) not null default 0 check(amount_refunded>=0);
alter table public.deals add column if not exists refund_status text not null default 'none' check(refund_status in ('none','partial','full'));

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  stripe_refund_id text not null unique,
  stripe_event_id uuid references public.stripe_events(id) on delete set null,
  stripe_payment_intent_id text,
  stripe_charge_id text,
  amount_cents integer not null check(amount_cents>=0),
  currency text not null check(currency ~ '^[a-z]{3}$'),
  status text not null check(status in ('pending','requires_action','succeeded','failed','canceled')),
  reason text,failure_reason text,
  stripe_created_at timestamptz not null,
  last_stripe_event_id text not null,
  last_stripe_event_created_at timestamptz not null,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index refunds_payment_intent_idx on public.refunds(stripe_payment_intent_id);
create index refunds_stripe_event_idx on public.refunds(stripe_event_id);
alter table public.refunds enable row level security;
revoke all on public.refunds from public,anon,authenticated;
grant select,insert,update on public.refunds to service_role;

create or replace function automation.is_qualifying_paid_hosted_event(p_stripe_event_id uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.stripe_events s left join public.payment_requests pr on pr.id=s.payment_request_id
    where s.id=p_stripe_event_id and s.product_key='hosted_event_deposit' and s.payment_status='paid'
      and s.amount_total>0 and s.livemode
      and (s.payment_request_id is null or (pr.status='paid' and pr.amount_due_now_cents=s.amount_total
        and pr.currency=s.currency and pr.stripe_checkout_session_id=s.stripe_session_id))
      and coalesce((select sum(r.amount_cents) from public.refunds r where r.stripe_event_id=s.id and r.status='succeeded'),0)<s.amount_total);
$$;

create function automation.refresh_payment_refunds(p_event_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare deal_row public.deals%rowtype; refunded numeric; collected numeric;
begin
  select d.* into deal_row from public.deals d join public.deal_payments dp on dp.deal_id=d.id where dp.stripe_event_id=p_event_id for update of d;
  if deal_row.id is null then return; end if;
  select coalesce(sum(dp.amount),0) into collected from public.deal_payments dp where dp.deal_id=deal_row.id;
  select coalesce(sum(r.amount_cents),0)/100.0 into refunded from public.refunds r
    join public.deal_payments dp on dp.stripe_event_id=r.stripe_event_id where dp.deal_id=deal_row.id and r.status='succeeded';
  update public.deals set amount_refunded=refunded,refund_status=case when refunded=0 then 'none' when refunded>=collected then 'full' else 'partial' end,updated_at=now() where id=deal_row.id;
  -- A refund does not itself authorize cancellation of an operational event.
  if refunded>0 then
    insert into public.tasks(prospect_id,client_id,event_id,title,description,priority,due_at,assigned_to,source,fingerprint)
    values(deal_row.prospect_id,deal_row.client_id,deal_row.event_id,'Review refunded event payment',
      'A Stripe refund was reconciled. Review the commercial agreement and coordinate any event changes with Operations. No event was automatically cancelled.',
      'high',now(),'michael','payment_refund_review','payment-refund-review:'||deal_row.id)
    on conflict(fingerprint) where fingerprint is not null do nothing;
  end if;
end
$$;
revoke all on function automation.refresh_payment_refunds(uuid) from public,anon,authenticated;
grant execute on function automation.refresh_payment_refunds(uuid) to service_role;

create function public.reconcile_stripe_refund(p_stripe_refund_id text,p_stripe_payment_intent_id text,p_stripe_charge_id text,
  p_amount_cents integer,p_currency text,p_status text,p_reason text,p_failure_reason text,
  p_stripe_refund_created_at timestamptz,p_stripe_event_created_at timestamptz,p_stripe_event_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare payment public.stripe_events%rowtype; previous public.refunds%rowtype; refund_id uuid;
begin
  if p_status not in ('pending','requires_action','succeeded','failed','canceled') or p_amount_cents<0 or nullif(p_stripe_refund_id,'') is null then
    return jsonb_build_object('reconciled',false,'reason','invalid_refund');
  end if;
  -- Serialize with payment ingestion, including refunds that arrive first.
  perform pg_advisory_xact_lock(hashtextextended('stripe-intent:'||coalesce(p_stripe_payment_intent_id,p_stripe_refund_id),0));
  select * into previous from public.refunds where stripe_refund_id=p_stripe_refund_id for update;
  if previous.id is not null and (p_stripe_event_created_at<previous.last_stripe_event_created_at
      or p_stripe_event_id=previous.last_stripe_event_id
      or (previous.status='succeeded' and p_status<>'succeeded')) then
    return jsonb_build_object('reconciled',true,'applied',false,'reason','stale_or_duplicate_event');
  end if;
  select * into payment from public.stripe_events where stripe_payment_intent_id=p_stripe_payment_intent_id order by created_at desc limit 1;
  if payment.id is not null and payment.currency<>lower(p_currency) then
    return jsonb_build_object('reconciled',false,'reason','refund_currency_mismatch');
  end if;
  insert into public.refunds(stripe_refund_id,stripe_event_id,stripe_payment_intent_id,stripe_charge_id,amount_cents,currency,status,reason,failure_reason,stripe_created_at,last_stripe_event_id,last_stripe_event_created_at)
  values(p_stripe_refund_id,payment.id,p_stripe_payment_intent_id,p_stripe_charge_id,p_amount_cents,lower(p_currency),p_status,p_reason,p_failure_reason,p_stripe_refund_created_at,p_stripe_event_id,p_stripe_event_created_at)
  on conflict(stripe_refund_id) do update set stripe_event_id=coalesce(refunds.stripe_event_id,excluded.stripe_event_id),amount_cents=excluded.amount_cents,status=excluded.status,failure_reason=excluded.failure_reason,last_stripe_event_id=excluded.last_stripe_event_id,last_stripe_event_created_at=excluded.last_stripe_event_created_at,updated_at=now()
  returning id into refund_id;
  if payment.id is not null then perform automation.refresh_payment_refunds(payment.id); end if;
  return jsonb_build_object('reconciled',true,'applied',true,'refund_id',refund_id,'matched_deal',exists(select 1 from public.deal_payments where stripe_event_id=payment.id));
end
$$;
revoke all on function public.reconcile_stripe_refund(text,text,text,integer,text,text,text,text,timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.reconcile_stripe_refund(text,text,text,integer,text,text,text,text,timestamptz,timestamptz,text) to service_role;

create function public.reconcile_checkout_payment(p_event_id text,p_session_id text,p_payment_request_id uuid,
  p_payment_intent_id text,p_amount_total integer,p_currency text,p_payment_status text,p_submission_id uuid,
  p_customer_email text,p_product_key text,p_paid_at timestamptz,p_livemode boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare request_row public.payment_requests%rowtype; payment public.stripe_events%rowtype; inquiry public.leads%rowtype;
  amount_matches boolean:=true; duplicate boolean:=false; existing_status text; kind text;
begin
  if nullif(p_event_id,'') is null or nullif(p_session_id,'') is null or p_amount_total<0 or p_currency !~ '^[a-z]{3}$' then raise exception 'Invalid checkout receipt'; end if;
  perform pg_advisory_xact_lock(hashtextextended('stripe-intent:'||coalesce(p_payment_intent_id,p_session_id),0));
  perform pg_advisory_xact_lock(hashtextextended('stripe-session:'||p_session_id,0));
  select * into payment from public.stripe_events where stripe_session_id=p_session_id for update;
  duplicate:=payment.id is not null;
  -- Never let an old unpaid delivery regress a settled payment or change its contract.
  if duplicate and payment.payment_status='paid' then
    return jsonb_build_object('payment',to_jsonb(payment),'duplicate',true,'eligible',automation.is_qualifying_paid_hosted_event(payment.id));
  end if;
  if p_payment_request_id is not null then
    select * into strict request_row from public.payment_requests where id=p_payment_request_id for update;
    amount_matches:=request_row.amount_due_now_cents=p_amount_total and request_row.currency=p_currency
      and request_row.stripe_checkout_session_id=p_session_id and request_row.status not in ('cancelled','expired','mismatch');
    if request_row.lead_id is not null then select * into inquiry from public.leads where id=request_row.lead_id; end if;
    if inquiry.id is null and request_row.deal_id is not null then
      select l.* into inquiry from public.leads l join public.deals d on d.prospect_id=l.prospect_id where d.id=request_row.deal_id order by l.created_at desc limit 1;
    end if;
    if p_payment_status='paid' then
      update public.payment_requests set status=case when amount_matches then 'paid' else 'mismatch' end,
        paid_at=case when amount_matches then p_paid_at else null end,stripe_payment_intent_id=p_payment_intent_id,updated_at=now() where id=request_row.id;
    end if;
  end if;
  if inquiry.id is null and p_submission_id is not null then select * into inquiry from public.leads where submission_id=p_submission_id; end if;
  if inquiry.id is null and p_customer_email is not null then select * into inquiry from public.leads where email_normalized=lower(trim(p_customer_email)) order by created_at desc limit 1; end if;
  kind:=coalesce(request_row.payment_kind,'deposit');
  if not duplicate then
    -- Attach any earlier refunds before paid-status triggers may create a deal.
    insert into public.stripe_events(stripe_event_id,stripe_session_id,lead_id,submission_id,customer_email,amount_total,currency,payment_status,checkout_mode,stripe_payment_intent_id,payment_request_id,payment_kind,product_key,paid_at,matched,livemode)
    values(p_event_id,p_session_id,inquiry.id,inquiry.submission_id,lower(trim(p_customer_email)),p_amount_total,p_currency,'unpaid','payment',p_payment_intent_id,request_row.id,kind,p_product_key,p_paid_at,inquiry.id is not null,p_livemode)
    returning * into payment;
  elsif payment.payment_request_id is distinct from request_row.id or payment.amount_total<>p_amount_total or payment.currency<>p_currency then
    raise exception 'Checkout contract changed';
  end if;
  update public.refunds set stripe_event_id=payment.id where stripe_event_id is null and stripe_payment_intent_id=p_payment_intent_id and currency=p_currency;
  update public.stripe_events set payment_status=p_payment_status,matched=inquiry.id is not null,lead_id=inquiry.id,submission_id=inquiry.submission_id where id=payment.id returning * into payment;
  -- Existing trigger writes the paid ledger. Correct its kind from the request,
  -- preserving the same payment/deal identity and existing stage vocabulary.
  update public.deal_payments set payment_kind=kind where stripe_event_id=payment.id;
  perform automation.refresh_payment_refunds(payment.id);
  if not amount_matches then
    insert into public.tasks(prospect_id,title,description,priority,due_at,assigned_to,source,fingerprint)
    values(inquiry.prospect_id,'Review mismatched checkout payment','The paid amount, currency, session, or request status does not match the approved payment request. No fulfillment was authorized.',
      'urgent',now(),'michael','payment_reconciliation','payment-mismatch:'||payment.id)
    on conflict(fingerprint) where fingerprint is not null do nothing;
  end if;
  return jsonb_build_object('payment',to_jsonb(payment),'duplicate',duplicate,'eligible',automation.is_qualifying_paid_hosted_event(payment.id),'amount_matches',amount_matches);
end
$$;
revoke all on function public.reconcile_checkout_payment(text,text,uuid,text,integer,text,text,uuid,text,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.reconcile_checkout_payment(text,text,uuid,text,integer,text,text,uuid,text,text,timestamptz,boolean) to service_role;
