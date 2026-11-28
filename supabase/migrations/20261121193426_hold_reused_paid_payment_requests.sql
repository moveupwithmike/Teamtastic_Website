create or replace function public.reconcile_checkout_payment(p_event_id text,p_session_id text,p_payment_request_id uuid,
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
    if request_row.status='paid' and request_row.stripe_checkout_session_id is distinct from p_session_id then
      select * into payment from public.stripe_events where payment_request_id=request_row.id order by created_at limit 1;
      insert into public.tasks(prospect_id,title,description,priority,due_at,assigned_to,source,fingerprint)
      values(inquiry.prospect_id,'Review second checkout against a paid request',
        'Stripe event '||p_event_id||' references already-paid request '||request_row.id||' using a different session '||p_session_id||'. Reconcile the extra payment manually.',
        'urgent',now(),'michael','payment_reconciliation','reused-paid-request:'||request_row.id||':'||p_session_id)
      on conflict(fingerprint) where fingerprint is not null do nothing;
      return jsonb_build_object('payment',to_jsonb(payment),'duplicate',false,'eligible',false,'reason','request_already_settled');
    end if;
    if p_payment_status='paid' and request_row.status<>'paid' then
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
  update public.stripe_events set payment_status=p_payment_status,paid_at=case when p_payment_status='paid' then p_paid_at else paid_at end,matched=inquiry.id is not null,lead_id=inquiry.id,submission_id=inquiry.submission_id where id=payment.id returning * into payment;
  -- Existing trigger writes the paid ledger. Correct its kind from the request,
  -- preserving the same payment/deal identity and existing stage vocabulary.
  update public.deal_payments set payment_kind=kind where stripe_event_id=payment.id;
  perform automation.refresh_payment_refunds(payment.id);
  if p_payment_status='paid' and not automation.is_qualifying_paid_hosted_event(payment.id) then
    insert into public.tasks(prospect_id,title,description,priority,due_at,assigned_to,source,fingerprint)
    values(inquiry.prospect_id,'Review checkout payment before fulfillment','This checkout needs review because its payment contract, product classification, refund state, or Stripe mode is not eligible for automatic fulfillment. Check the payment receipt and approved request.',
      'urgent',now(),'michael','payment_reconciliation','payment-mismatch:'||payment.id)
    on conflict(fingerprint) where fingerprint is not null do nothing;
  end if;
  return jsonb_build_object('payment',to_jsonb(payment),'duplicate',duplicate,'eligible',automation.is_qualifying_paid_hosted_event(payment.id),'amount_matches',amount_matches);
end
$$;
revoke all on function public.reconcile_checkout_payment(text,text,uuid,text,integer,text,text,uuid,text,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.reconcile_checkout_payment(text,text,uuid,text,integer,text,text,uuid,text,text,timestamptz,boolean) to service_role;
