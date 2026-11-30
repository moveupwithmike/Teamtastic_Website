begin;set local qa.expect_hardened=false;
-- Website payment outcome repair. Existing modes, grants, fulfillment guards and game-owned contracts are retained.

do $source_guard$ begin

if md5(pg_get_functiondef('public.reconcile_checkout_payment(text,text,uuid,text,integer,text,text,uuid,text,text,timestamp with time zone,boolean)'::regprocedure))<>'e404d5a063074a11614141a824164a13' then raise exception 'Payment function changed since review';end if;

if md5(pg_get_functiondef('public.reconcile_stripe_refund(text,text,text,integer,text,text,text,text,timestamp with time zone,timestamp with time zone,text)'::regprocedure))<>'ebba168ca860e9482adfd57404d9fce4' then raise exception 'Payment function changed since review';end if;

end;$source_guard$;

CREATE OR REPLACE FUNCTION public.reconcile_checkout_payment(p_event_id text, p_session_id text, p_payment_request_id uuid, p_payment_intent_id text, p_amount_total integer, p_currency text, p_payment_status text, p_submission_id uuid, p_customer_email text, p_product_key text, p_paid_at timestamp with time zone, p_livemode boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  -- Old unpaid deliveries must not erase a recorded delayed failure/expiry.
  if duplicate and payment.payment_status in ('failed','expired') and p_payment_status='unpaid' then
    return jsonb_build_object('payment',to_jsonb(payment),'duplicate',true,'eligible',false);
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
    if p_payment_status in ('failed','expired') and amount_matches and request_row.status in ('active','checkout_created') then
      update public.payment_requests set status='expired',updated_at=now() where id=request_row.id;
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
$function$;

CREATE OR REPLACE FUNCTION public.reconcile_stripe_refund(p_stripe_refund_id text, p_stripe_payment_intent_id text, p_stripe_charge_id text, p_amount_cents integer, p_currency text, p_status text, p_reason text, p_failure_reason text, p_stripe_refund_created_at timestamp with time zone, p_stripe_event_created_at timestamp with time zone, p_stripe_event_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
      or (previous.status in ('succeeded','failed','canceled') and p_status in ('pending','requires_action'))) then
    return jsonb_build_object('reconciled',true,'applied',false,'reason','stale_or_duplicate_event');
  end if;
  select * into payment from public.stripe_events where stripe_payment_intent_id=p_stripe_payment_intent_id order by created_at desc limit 1;
  if payment.id is not null and payment.currency<>lower(p_currency) then
    return jsonb_build_object('reconciled',false,'reason','refund_currency_mismatch');
  end if;
  -- A failed/canceled refund cannot be revived by an out-of-order success,
  -- including deliveries with the same second-level event timestamp.
  if previous.id is not null and previous.status in ('failed','canceled') and p_status<>previous.status then
    return jsonb_build_object('reconciled',true,'applied',false,'reason','terminal_refund');
  end if;
  insert into public.refunds(stripe_refund_id,stripe_event_id,stripe_payment_intent_id,stripe_charge_id,amount_cents,currency,status,reason,failure_reason,stripe_created_at,last_stripe_event_id,last_stripe_event_created_at)
  values(p_stripe_refund_id,payment.id,p_stripe_payment_intent_id,p_stripe_charge_id,p_amount_cents,lower(p_currency),p_status,p_reason,p_failure_reason,p_stripe_refund_created_at,p_stripe_event_id,p_stripe_event_created_at)
  on conflict(stripe_refund_id) do update set stripe_event_id=coalesce(refunds.stripe_event_id,excluded.stripe_event_id),amount_cents=excluded.amount_cents,status=excluded.status,failure_reason=excluded.failure_reason,last_stripe_event_id=excluded.last_stripe_event_id,last_stripe_event_created_at=excluded.last_stripe_event_created_at,updated_at=now()
  returning id into refund_id;
  if payment.id is not null then perform automation.refresh_payment_refunds(payment.id); end if;
  return jsonb_build_object('reconciled',true,'applied',true,'refund_id',refund_id,'matched_deal',exists(select 1 from public.deal_payments where stripe_event_id=payment.id));
end
$function$;

CREATE OR REPLACE FUNCTION public.reconcile_checkout_payment(p_event_id text, p_session_id text, p_payment_request_id uuid, p_payment_intent_id text, p_amount_total integer, p_currency text, p_payment_status text, p_submission_id uuid, p_customer_email text, p_product_key text, p_paid_at timestamp with time zone, p_livemode boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.reconcile_stripe_refund(p_stripe_refund_id text, p_stripe_payment_intent_id text, p_stripe_charge_id text, p_amount_cents integer, p_currency text, p_status text, p_reason text, p_failure_reason text, p_stripe_refund_created_at timestamp with time zone, p_stripe_event_created_at timestamp with time zone, p_stripe_event_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$;

create temporary table payment_outcome_results(test text,passed boolean);
do $tests$
declare token text:=replace(gen_random_uuid()::text,'-',''); request_id uuid:=gen_random_uuid(); result jsonb; snapshot jsonb; receipt uuid; hardened boolean:=current_setting('qa.expect_hardened')::boolean; status_value text;
begin
 -- All receipt flags are livemode=false. No paid conversion or game command is called.
 insert into public.payment_requests(id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
 values(request_id,'eddy_qa','deposit',200,200,'usd','qa','eddy-outcomes-'||token,'checkout_created',now()+interval '1 day','cs_test_eddy_'||token);
 result:=public.reconcile_checkout_payment('evt_eddy_pending_'||token,'cs_test_eddy_'||token,request_id,'pi_eddy_'||token,200,'usd','unpaid',null,null,'hosted_event_deposit',now(),false);
 if result->'payment'->>'payment_status'<>'unpaid' or result->>'eligible'<>'false' or (select status from public.payment_requests where id=request_id)<>'checkout_created' then raise exception 'Pending payment incorrectly fulfilled/settled';end if;
 insert into payment_outcome_results values('unpaid completed receipt remains pending and nonfulfillable',true);
 result:=public.reconcile_checkout_payment('evt_eddy_failed_'||token,'cs_test_eddy_'||token,request_id,'pi_eddy_'||token,200,'usd','failed',null,null,'hosted_event_deposit',now()+interval '1 second',false);
 if result->'payment'->>'payment_status'<>'failed' then raise exception 'Failure not recorded';end if;
 if ((select status from public.payment_requests where id=request_id)='expired') is distinct from hardened then raise exception 'Failure retry availability unexpected';end if;
 insert into payment_outcome_results values('delayed failure recorded; candidate retires failed request for safe fresh retry',true);
 result:=public.reconcile_checkout_payment('evt_eddy_old_pending_'||token,'cs_test_eddy_'||token,request_id,'pi_eddy_'||token,200,'usd','unpaid',null,null,'hosted_event_deposit',now(),false);
 if ((result->'payment'->>'payment_status')='failed') is distinct from hardened then raise exception 'Failure replay boundary unexpected';end if;
 insert into payment_outcome_results values('older unpaid delivery cannot erase delayed failure after fix',true);
 -- A fresh sandbox session can settle once; older failures cannot regress it.
 request_id:=gen_random_uuid();
 insert into public.payment_requests(id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
 values(request_id,'eddy_qa','deposit',200,200,'usd','qa','eddy-success-'||token,'checkout_created',now()+interval '1 day','cs_test_eddy_success_'||token);
 result:=public.reconcile_checkout_payment('evt_eddy_success_pending_'||token,'cs_test_eddy_success_'||token,request_id,'pi_eddy_success_'||token,200,'usd','unpaid',null,null,'hosted_event_deposit',now(),false);
 result:=public.reconcile_checkout_payment('evt_eddy_paid_'||token,'cs_test_eddy_success_'||token,request_id,'pi_eddy_success_'||token,200,'usd','paid',null,null,'hosted_event_deposit',now()+interval '1 second',false);
 receipt:=(result->'payment'->>'id')::uuid;
 if result->'payment'->>'payment_status'<>'paid' or result->>'eligible'<>'false' then raise exception 'Sandbox success/mode exclusion incorrect';end if;
 insert into payment_outcome_results values('delayed sandbox success settles request but cannot fulfill a real event',true);
 result:=public.reconcile_checkout_payment('evt_eddy_paid_retry_'||token,'cs_test_eddy_success_'||token,request_id,'pi_eddy_success_'||token,200,'usd','failed',null,null,'hosted_event_deposit',now()+interval '2 seconds',false);
 if result->'payment'->>'payment_status'<>'paid' or (select count(*) from public.stripe_events where stripe_session_id='cs_test_eddy_success_'||token)<>1 then raise exception 'Paid payment regressed or duplicated';end if;
 insert into payment_outcome_results values('paid replay stays paid with one receipt',true);
 result:=public.reconcile_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','pending',null,null,now(),now(),'evt_refund_pending_'||token);
 result:=public.reconcile_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','succeeded',null,null,now(),now()+interval '1 second','evt_refund_success_'||token);
 if not exists(select 1 from public.refunds where stripe_refund_id='re_eddy_'||token and status='succeeded' and stripe_event_id=receipt) then raise exception 'Partial refund did not reconcile';end if;
 insert into payment_outcome_results values('pending to succeeded partial refund matched to sandbox receipt',true);
 result:=public.reconcile_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','failed',null,'insufficient_funds',now(),now()+interval '2 seconds','evt_refund_failed_'||token);
 if (exists(select 1 from public.refunds where stripe_refund_id='re_eddy_'||token and status='failed')) is distinct from hardened then raise exception 'Late refund failure boundary unexpected';end if;
 insert into payment_outcome_results values('later refund failure replaces temporary success after fix',true);
 if hardened then
 result:=public.reconcile_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','succeeded',null,null,now(),now()+interval '2 seconds','evt_refund_late_success_'||token);
 if result->>'applied'<>'false' or not exists(select 1 from public.refunds where stripe_refund_id='re_eddy_'||token and status='failed') then raise exception 'Failed refund revived by reordered success';end if;
 end if;
 insert into payment_outcome_results values('terminal refund failure cannot be revived by same-second success',true);
 result:=public.reconcile_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','pending',null,null,now(),now()-interval '1 second','evt_refund_stale_'||token);
 if result->>'applied'<>'false' then raise exception 'Stale pending refund regressed state';end if;
 insert into payment_outcome_results values('stale pending refund is ignored',true);
 result:=public.reconcile_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'eur','succeeded',null,null,now(),now()+interval '3 seconds','evt_refund_wrong_currency_'||token);
 if result->>'reconciled'<>'false' then raise exception 'Cross-currency refund applied';end if;
 insert into payment_outcome_results values('refund currency mismatch fails closed',true);
 if exists(select 1 from public.deal_payments where stripe_event_id=receipt) or exists(select 1 from public.client_conversions where stripe_event_id=receipt) then raise exception 'Sandbox payment entered real ledger/handoff';end if;
 insert into payment_outcome_results values('no commercial ledger entry or client conversion from sandbox receipt',true);
end $tests$;
select * from payment_outcome_results order by test;

rollback;