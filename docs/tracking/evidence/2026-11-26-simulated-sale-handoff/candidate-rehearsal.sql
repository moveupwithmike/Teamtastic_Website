-- Simulated sale handoff only. No Stripe API, host, player or gameplay calls.
-- All synthetic financial flags, identities, commercial rows and draft events roll back.
begin;
create temp table qa_sale_function_guards as select oid,proowner,prosecdef,proacl,proconfig from pg_proc where oid in ('public.process_paid_conversion_after_eligibility(uuid)'::regprocedure,'private.finalize_event_request_conversion(uuid,uuid,timestamptz)'::regprocedure);
-- Refuse to overwrite a concurrently changed commercial function.
do $guard$
begin
  if md5(pg_get_functiondef('public.process_paid_conversion_after_eligibility(uuid)'::regprocedure)) <> '2cc1273f5fcefe2ca2b990ec265e10a3'
    or md5(pg_get_functiondef('private.finalize_event_request_conversion(uuid,uuid,timestamptz)'::regprocedure)) <> '37fc74ea6b0094449642c31d05111000' then
    raise exception 'Commercial handoff function changed since review; refresh the repair before applying';
  end if;
end
$guard$;

-- Commercial/client handoff recovery only. No game, Host, Stripe provider or outbound changes.
-- CREATE OR REPLACE preserves existing ownership, signatures and EXECUTE grants.

CREATE OR REPLACE FUNCTION public.process_paid_conversion_after_eligibility(p_stripe_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_config public.system_config%rowtype;
  v_payment public.stripe_events%rowtype;
  v_lead public.leads%rowtype;
  v_existing public.client_conversions%rowtype;
  v_prospect public.prospects%rowtype;
  v_client public.clients%rowtype;
  v_resolution jsonb;
  v_handoff jsonb;
  v_company_id uuid;
  v_client_id uuid;
  v_deal_id uuid;
  v_timezone text := 'America/New_York';
  v_participants integer;
  v_amount numeric(12,2);
begin
  select * into v_config from public.system_config where id = true;
  if v_config.id is null or not v_config.master_enabled then
    return jsonb_build_object('converted', false, 'reason', 'master_kill_switch');
  end if;
  if not v_config.phase4_lifecycle_enabled then
    return jsonb_build_object('converted', false, 'reason', 'phase4_lifecycle_disabled');
  end if;

  select * into v_payment from public.stripe_events
  where id = p_stripe_event_id for update;
  if v_payment.id is null then
    return jsonb_build_object('converted', false, 'reason', 'stripe_event_not_found');
  end if;
  if v_payment.product_key <> 'hosted_event_deposit' or v_payment.payment_status <> 'paid' then
    return jsonb_build_object('converted', false,
      'reason', 'not_a_paid_hosted_event_deposit');
  end if;
  select * into v_existing from public.client_conversions
  where stripe_event_id = v_payment.id;
  if v_existing.id is not null then
    return jsonb_build_object('converted', v_existing.client_id is not null,
      'duplicate', true, 'status', v_existing.status,
      'client_id', v_existing.client_id, 'event_id', v_existing.event_id,
      'handoff_id', v_existing.decision->>'handoff_id',
      'event_request_id', v_existing.decision->>'event_request_id');
  end if;

  if v_payment.lead_id is not null then
    select * into v_lead from public.leads where id = v_payment.lead_id;
  end if;
  if v_lead.id is null and v_payment.customer_email is not null then
    select * into v_lead from public.leads
    where email_normalized = lower(btrim(v_payment.customer_email))
    order by created_at desc limit 1;
  end if;
  v_amount := round(v_payment.amount_total::numeric / 100, 2);
  if v_lead.id is null then
    insert into public.client_conversions(stripe_event_id, status, amount, currency, decision)
    values (v_payment.id, 'needs_lead_match', v_amount, v_payment.currency,
      jsonb_build_object('reason', 'no_matching_lead', 'send_enabled', false));
    return jsonb_build_object('converted', false, 'status', 'needs_lead_match');
  end if;

  if v_lead.prospect_id is not null then
    select * into v_prospect from public.prospects where id = v_lead.prospect_id;
  end if;
  if v_prospect.id is null then
    insert into public.prospects(full_name, email, phone, source, status,
      last_inbound_at, metadata)
    values (v_lead.name, v_lead.email_normalized, v_lead.phone, 'inbound',
      'converted', v_lead.created_at,
      jsonb_build_object('converted_from_lead_id', v_lead.id))
    on conflict (email_normalized) where email_normalized is not null
    do update set status = 'converted', updated_at = now()
    returning * into v_prospect;
    update public.leads set prospect_id = v_prospect.id where id = v_lead.id;
  end if;
  v_company_id := v_prospect.company_id;

  v_resolution := public.create_or_resolve_client(
    coalesce(nullif(btrim(v_lead.company), ''), v_lead.name),
    v_lead.name, v_lead.email_normalized, v_lead.phone,
    null, null, v_company_id, null, 'paid_deposit', null,
    v_lead.team_size, null, v_lead.message, true, 'client_admin', false
  );
  if v_resolution->>'status' = 'review_required' then
    insert into public.client_conversions(
      stripe_event_id, lead_id, prospect_id, company_id, status, amount, currency, decision
    ) values (
      v_payment.id, v_lead.id, v_prospect.id, v_company_id, 'failed',
      v_amount, v_payment.currency,
      jsonb_build_object('reason', 'client_identity_review_required',
        'review', v_resolution, 'send_enabled', false)
    );
    insert into public.tasks(prospect_id, title, description, priority, due_at, source, fingerprint)
    values (v_prospect.id, 'Review paid client identity',
      'A verified deposit matched a possible duplicate client. Resolve the identity before Operations handoff.',
      'urgent', now(), 'paid_conversion_identity_review',
      'paid-conversion:identity-review:' || v_payment.id::text)
    on conflict (fingerprint) where fingerprint is not null do nothing;
    return jsonb_build_object('converted', false, 'status', 'needs_client_review',
      'review', v_resolution);
  end if;

  v_client_id := (v_resolution->>'client_id')::uuid;
  select * into v_client from public.clients where id = v_client_id for update;
  update public.clients
  set primary_prospect_id = coalesce(primary_prospect_id, v_prospect.id),
      first_closed_at = coalesce(first_closed_at, v_payment.paid_at),
      lifetime_value = lifetime_value + v_amount,
      updated_at = now()
  where id = v_client_id returning * into v_client;
  update public.prospects set company_id = coalesce(company_id, v_client.company_id),
    status = 'converted', updated_at = now() where id = v_prospect.id;
  update public.leads set status = 'converted', updated_at = now() where id = v_lead.id;
  if v_client.company_id is not null then
    update public.companies set lifecycle_stage = 'client', updated_at = now()
    where id = v_client.company_id;
  end if;

  if v_payment.payment_request_id is not null then
    select pr.deal_id into v_deal_id from public.payment_requests pr
    where pr.id = v_payment.payment_request_id;
  end if;
  if v_deal_id is null then
    select d.id into v_deal_id from public.deals d
    where d.prospect_id = v_prospect.id and d.outcome = 'won'
    order by d.won_at desc nulls last, d.updated_at desc limit 1;
  end if;
  if exists (select 1 from pg_catalog.pg_timezone_names where name = v_lead.event_timezone) then
    v_timezone := v_lead.event_timezone;
  end if;
  if coalesce(v_lead.team_size, '') ~ '^[0-9]+$' then
    v_participants := v_lead.team_size::integer;
  end if;

  v_handoff := public.create_commercial_handoff(
    v_deal_id, 'paid-conversion:' || v_payment.id::text,
    jsonb_build_object('package', v_lead.package_interest,
      'budget_range', v_lead.budget_range, 'amount_paid', v_amount,
      'currency', v_payment.currency, 'stripe_event_id', v_payment.id),
    v_lead.email_normalized, v_participants, null,
    concat_ws(E'\n', nullif(v_lead.message, ''),
      case when v_lead.preferred_event_date is not null
        then 'Preferred date (not yet operationally confirmed): ' || v_lead.preferred_event_date::text end,
      case when nullif(v_lead.preferred_time, '') is not null
        then 'Preferred time: ' || v_lead.preferred_time end),
    coalesce(nullif(btrim(v_lead.occasion), ''), 'Teamtastic event'),
    coalesce(nullif(btrim(v_lead.company), ''), v_lead.name), true,
    v_timezone, 60
  );

  -- Preserve the customer's preferences for the client portal without treating
  -- them as an agreed time or creating a delivery event. Existing staff values win.
  if nullif(v_handoff->>'event_request_id', '') is not null then
    update public.event_requests
    set preferred_date = coalesce(preferred_date, v_lead.preferred_event_date),
        preferred_time = coalesce(nullif(btrim(preferred_time), ''),
          nullif(btrim(v_lead.preferred_time), '')),
        updated_at = now()
    where id = (v_handoff->>'event_request_id')::uuid
      and client_id = v_client_id
      and converted_event_id is null;
  end if;

  insert into public.client_conversions(
    stripe_event_id, lead_id, prospect_id, company_id, client_id, event_id,
    status, amount, currency, deal_id, decision
  ) values (
    v_payment.id, v_lead.id, v_prospect.id, v_client.company_id, v_client_id,
    nullif(v_handoff->>'event_id', '')::uuid, 'needs_event_details',
    v_amount, v_payment.currency, v_deal_id,
    jsonb_build_object('send_enabled', false,
      'canonical_resolution', v_resolution->>'status',
      'handoff_id', v_handoff->>'handoff_id',
      'event_request_id', v_handoff->>'event_request_id',
      'event_time_needs_confirmation', true)
  );

  insert into public.tasks(prospect_id, client_id, event_id, title, description,
    priority, due_at, source, fingerprint)
  values (v_prospect.id, v_client_id, nullif(v_handoff->>'event_id', '')::uuid,
    'Start paid client onboarding: ' || v_client.name,
    'Deposit received. Confirm event date, time, format, attendee count, goals, and staffing before creating or scheduling the delivery event.',
    'urgent', now(), 'phase4_paid_conversion',
    'phase4:paid_onboarding:' || v_payment.id::text)
  on conflict (fingerprint) where fingerprint is not null do nothing;

  return jsonb_build_object('converted', true, 'duplicate', false,
    'status', 'needs_event_details', 'client_id', v_client_id,
    'event_id', nullif(v_handoff->>'event_id', '')::uuid,
    'handoff_id', v_handoff->>'handoff_id',
    'event_request_id', v_handoff->>'event_request_id', 'send_enabled', false);
end;
$function$;


CREATE OR REPLACE FUNCTION private.finalize_event_request_conversion(p_request_id uuid, p_event_id uuid, p_expected_version timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(request_id uuid, event_id uuid, deal_id uuid, deal_link_outcome text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_request public.event_requests%rowtype;
  v_event public.events%rowtype;
begin
  if auth.uid() is null or not exists (
    select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_request from public.event_requests where id = p_request_id for update;
  if v_request.id is null then raise exception 'Event request not found'; end if;
  if v_request.converted_event_id is not null then
    if v_request.converted_event_id is distinct from p_event_id then
      raise exception 'Event request already converted';
    end if;
    select * into v_event from public.events where id = p_event_id for update;
    if v_event.id is null then raise exception 'Event not found'; end if;
    if v_event.client_id is distinct from v_request.client_id then
      raise exception 'Event and request must belong to the same client';
    end if;
    if v_request.deal_id is not null and not exists (
      select 1 from public.deals d where d.id = v_request.deal_id
        and d.client_id = v_request.client_id and d.event_id = v_event.id
    ) then
      raise exception 'Linked deal does not match the converted event';
    end if;
    -- A retry of the same committed link is read-only, even with its old version.
    return query select v_request.id, v_event.id, v_request.deal_id,
      case when v_request.deal_id is null then 'unlinked' else 'linked' end;
    return;
  end if;
  if p_expected_version is not null and v_request.updated_at is distinct from p_expected_version then
    raise exception 'Event request changed; refresh and try again' using errcode = '40001';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null then raise exception 'Event not found'; end if;
  if v_event.client_id is distinct from v_request.client_id then
    raise exception 'Event and request must belong to the same client';
  end if;

  update public.event_requests
  set status = 'converted', converted_event_id = v_event.id, updated_at = now()
  where id = v_request.id;

  if v_request.deal_id is not null then
    update public.deals d
    set event_id = v_event.id,
        client_id = coalesce(d.client_id, v_request.client_id),
        stage = case when automation.deal_stage_rank(d.stage) < 90 then 'event_scheduled' else d.stage end,
        stage_source = case when automation.deal_stage_rank(d.stage) < 90 then 'event_request_conversion' else d.stage_source end,
        stage_source_id = case when automation.deal_stage_rank(d.stage) < 90 then v_request.id::text else d.stage_source_id end,
        next_action = case when automation.deal_stage_rank(d.stage) < 90 then 'Complete client onboarding and confirm event readiness' else d.next_action end,
        next_action_due_at = case when automation.deal_stage_rank(d.stage) < 90 then now() else d.next_action_due_at end,
        updated_at = now()
    where d.id = v_request.deal_id
      and (d.client_id is null or d.client_id = v_request.client_id);
    if not found then raise exception 'Linked deal does not belong to this client'; end if;
  end if;

  return query select v_request.id, v_event.id, v_request.deal_id,
    case when v_request.deal_id is null then 'unlinked' else 'linked' end;
end;
$function$;

create temp table qa_sale_results(value jsonb);
do $$
declare
 l uuid:=gen_random_uuid(); p uuid; d uuid:=gen_random_uuid(); proposal uuid:=gen_random_uuid(); pr uuid:=gen_random_uuid();
 buyer uuid:=gen_random_uuid(); operator_id uuid:=gen_random_uuid(); foreign_client uuid:=gen_random_uuid();
 e uuid:=gen_random_uuid(); other_event uuid:=gen_random_uuid(); foreign_event uuid:=gen_random_uuid();
 token text:=replace(gen_random_uuid()::text,'-',''); email text; payment_id uuid; r jsonb; converted jsonb; replay jsonb; summary jsonb;
 c uuid; req uuid; old_version timestamptz; initial_value numeric; date_ok boolean; retry_ok boolean:=false; stale_denied boolean:=false; foreign_denied boolean:=false; client_denied boolean:=false; conflict_denied boolean:=false; hash_before text;
begin
 select md5(jsonb_agg(to_jsonb(s) order by id)::text) into hash_before from public.system_config s;
 email:='eddy-sale-'||token||'@example.invalid';
 insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at) values
 (buyer,'authenticated','authenticated',email,now(),now(),now()),
 (operator_id,'authenticated','authenticated','eddy-operator-'||token||'@example.invalid',now(),now(),now());
 update public.users set role='client' where id=buyer;
 update public.users set role='admin',active=true where id=operator_id;
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);execute 'set local role service_role';
 insert into public.leads(id,submission_id,name,email,email_normalized,company,team_size,preferred_event_date,event_timezone,preferred_time,lead_source,audience_type,context)
 values(l,gen_random_uuid(),'EDDY QA Sale',email,email,'EDDY QA Sale '||token,'24','2030-12-17','America/New_York','14:00','event_quiz','corporate','{"synthetic_test":true}');
 p:=public.sync_inbound_lead(l);
 insert into public.deals(id,prospect_id,title,stage,outcome,expected_value,currency,next_action,next_action_due_at,source)
 values(d,p,'EDDY QA simulated sale','proposal_sent','open',1000,'usd','QA payment rehearsal',now(),'qa');
 insert into public.proposals(id,deal_id,prospect_id,recipient_email,package_name,price,expires_on,subject,body_text,deposit_url,status,approved_at,approved_by,sent_at,provider_message_id)
 values(proposal,d,p,email,'EDDY QA package',1000,current_date+7,'EDDY QA','Synthetic only','https://example.invalid/qa','sent',now(),'qa',now(),'qa-provider-'||token);
 insert into public.payment_requests(id,deal_id,proposal_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
 values(pr,d,proposal,'office_proposal','deposit',100000,50000,'usd','qa','qa-handoff:'||token,'checkout_created',now()+interval '1 day','cs_qa_handoff_'||token);
 -- true is a fabricated receipt flag inside this rollback transaction, never a real Stripe charge.
 r:=public.reconcile_checkout_payment('evt_qa_handoff_'||token,'cs_qa_handoff_'||token,pr,'pi_qa_handoff_'||token,50000,'usd','paid',null,'different-payer-'||token||'@example.invalid','hosted_event_deposit',now(),true);
 payment_id:=(r#>>'{payment,id}')::uuid;
 assert r->>'eligible'='true','simulated paid contract rejected';
 assert (r#>>'{payment,lead_id}')::uuid=l,'changed payer email lost lead attribution';
 converted:=public.process_paid_conversion(payment_id);
 assert converted->>'converted'='true' and converted->>'event_id' is null,'preferred date must not auto-create delivery event';
 c:=(converted->>'client_id')::uuid;req:=(converted->>'event_request_id')::uuid;
 assert c is not null and req is not null,'client/request not linked';
 assert exists(select 1 from public.commercial_handoffs where event_request_id=req and client_id=c and deal_id=d),'handoff identity mismatch';
 select lifetime_value into initial_value from public.clients where id=c;
 replay:=public.process_paid_conversion(payment_id);
 assert replay->>'duplicate'='true' and (replay->>'client_id')::uuid=c and (replay->>'event_request_id')::uuid=req,'payment retry duplicated handoff';
 assert (select lifetime_value=initial_value from public.clients where id=c),'retry counted revenue twice';
 assert (select count(*)=1 from public.deal_payments where stripe_event_id=payment_id),'payment ledger duplicated';
 assert (select count(*)=1 from public.commercial_handoffs where source_fingerprint='paid-conversion:'||payment_id),'handoff duplicated';
 -- Test-mode receipts are independently refused by the production eligibility gate.
 update public.stripe_events set livemode=false where id=payment_id;
 assert not automation.is_qualifying_paid_hosted_event(payment_id),'test-mode receipt qualified for production';
 assert public.process_paid_conversion(payment_id)->>'converted'='false','test-mode receipt fulfilled';
 update public.stripe_events set livemode=true where id=payment_id;
 update public.client_contacts set user_id=buyer,portal_role='organizer' where client_id=c; -- freshly created isolated client only
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);execute 'set local role authenticated';
 summary:=public.get_client_portal_summary();
 assert summary->>'client_id'=c::text,'ordinary client summary unavailable';
 assert summary#>>'{payments,0,status}'='deposit_received' and (summary#>>'{payments,0,amount_paid}')::numeric=500 and (summary#>>'{payments,0,remaining_amount}')::numeric=500,'client payment summary incorrect';
 assert summary#>>'{payments,0,can_pay_deposit}'='false','client offered second deposit';
 date_ok:=summary#>>'{requests,0,preferred_date}'='2030-12-17' and summary#>>'{requests,0,preferred_time}'='14:00' and summary#>>'{requests,0,timezone}'='America/New_York';
 begin perform public.finalize_event_request_conversion(req,e,null);exception when insufficient_privilege then client_denied:=true;end;
 execute 'reset role';
 insert into public.events(id,client_id,host_code,title,status,mode,scheduled_start_time,event_timezone,settings) values
 (e,c,'QA-SALE-DRAFT-'||token,'EDDY QA linked draft','draft','individual','2030-12-17T19:00:00Z','America/New_York','{"synthetic_test":true}'),
 (other_event,c,'QA-SALE-OTHER-'||token,'EDDY QA conflict draft','draft','individual','2030-12-18T19:00:00Z','America/New_York','{"synthetic_test":true}');
 insert into public.clients(id,name,email) values(foreign_client,'EDDY QA other client','foreign-'||token||'@example.invalid');
 insert into public.events(id,client_id,host_code,title,status,mode) values(foreign_event,foreign_client,'QA-SALE-FOREIGN-'||token,'EDDY QA foreign draft','draft','individual');
 select updated_at into old_version from public.event_requests where id=req;
 perform set_config('request.jwt.claim.sub',operator_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',operator_id)::text,true);execute 'set local role authenticated';
 begin perform public.finalize_event_request_conversion(req,foreign_event,null);exception when others then if sqlerrm='Event and request must belong to the same client' then foreign_denied:=true;else raise;end if;end;
 begin perform public.finalize_event_request_conversion(req,e,'2000-01-01');exception when serialization_failure then stale_denied:=true;end;
 perform public.finalize_event_request_conversion(req,e,old_version);
 begin perform public.finalize_event_request_conversion(req,e,old_version);retry_ok:=true;exception when others then if sqlerrm<>'Event request already converted' then raise;end if;end;
 begin perform public.finalize_event_request_conversion(req,other_event,null);exception when others then if sqlerrm='Event request already converted' then conflict_denied:=true;else raise;end if;end;
 execute 'reset role';
 assert (select event_id=e and client_id=c from public.deals where id=d),'deal event link lost';
 assert (select event_id=e from public.client_conversions where stripe_event_id=payment_id),'conversion event link lost';
 assert (select event_id=e from public.commercial_handoffs where event_request_id=req),'handoff event link lost';
 assert (select status='draft' and host_id is null from public.events where id=e),'event incorrectly published/staffed';
 assert not exists(select 1 from public.players where event_id=e),'player created during commercial handoff';
 assert not exists(select 1 from public.event_host_assignments where event_id=e),'host assigned during commercial handoff';
 assert hash_before=(select md5(jsonb_agg(to_jsonb(s) order by id)::text) from public.system_config s),'operating controls changed';
 insert into qa_sale_results values(jsonb_build_object('paid_contract_and_payer_attribution',true,'single_client_request_and_handoff',true,'payment_retry_no_duplicate_revenue',true,'test_mode_receipt_not_production_eligible',true,'client_deposit_balance_and_no_second_deposit',true,'preferred_date_time_visible',coalesce(date_ok,false),'ordinary_client_finalize_denied',client_denied,'foreign_event_denied',foreign_denied,'stale_version_denied',stale_denied,'same_event_finalize_retry_safe',retry_ok,'different_event_relink_denied',conflict_denied,'all_links_match_one_draft',true,'no_host_players_or_gameplay',true,'controls_unchanged',true));
end $$;
do $$begin assert not exists(select 1 from qa_sale_function_guards b join pg_proc p on p.oid=b.oid where p.proowner is distinct from b.proowner or p.prosecdef is distinct from b.prosecdef or p.proacl is distinct from b.proacl or p.proconfig is distinct from b.proconfig),'function security or grants changed';end $$;
select value||jsonb_build_object('function_security_and_grants_unchanged',true) as checks from qa_sale_results;
rollback;
