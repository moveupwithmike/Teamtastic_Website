-- Uses real service-role contracts; rolls back all commercial/operations data.
begin;
set local request.jwt.claims='{"role":"service_role"}';
set local role service_role;
do $$
declare
  l uuid:=gen_random_uuid(); p uuid; d uuid:=gen_random_uuid(); pr uuid:=gen_random_uuid(); prop uuid:=gen_random_uuid();
  token text:=replace(gen_random_uuid()::text,'-',''); r jsonb; converted jsonb; payment_id uuid; refund_result jsonb; operator_id uuid; delivery jsonb; request_id uuid;
begin
  update public.system_config set phase4_lifecycle_enabled=true where id=true;
  insert into public.leads(id,submission_id,name,email,email_normalized,company,team_size,preferred_event_date,event_timezone,preferred_time,lead_source,audience_type,context)
  values(l,gen_random_uuid(),'Payment recovery QA','qa-'||token||'@example.invalid','qa-'||token||'@example.invalid','QA '||token,'25','2026-12-17','America/New_York','14:00','event_quiz','corporate','{"synthetic_test":true}');
  p:=public.sync_inbound_lead(l);
  insert into public.deals(id,prospect_id,title,stage,outcome,expected_value,currency,next_action,next_action_due_at,source)
  values(d,p,'QA hosted event','proposal_sent','open',875,'usd','Await approved payment',now(),'qa');
  insert into public.proposals(id,deal_id,prospect_id,recipient_email,package_name,price,expires_on,subject,body_text,deposit_url,status,approved_at,approved_by,sent_at,provider_message_id)
  values(prop,d,p,'qa-'||token||'@example.invalid','Hosted game show',875,current_date+7,'QA','QA','https://example.invalid/qa','sent',now(),'qa',now(),'qa-provider-'||token);
  insert into public.payment_requests(id,deal_id,proposal_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
  values(pr,d,prop,'office_proposal','full_payment',87500,87500,'usd','qa','qa:'||token,'checkout_created',now()+interval '1 day','cs_qa_'||token);
  r:=public.reconcile_checkout_payment('evt_qa_'||token,'cs_qa_'||token,pr,'pi_qa_'||token,87500,'usd','paid',null,'different-payer-'||token||'@example.invalid','hosted_event_deposit',now(),true);
  payment_id:=(r->'payment'->>'id')::uuid;
  if r->>'eligible'<>'true' then raise exception 'Correct payment was rejected: %',r; end if;
  if (r->'payment'->>'lead_id')::uuid is distinct from l then raise exception 'Changed payer email orphaned deal'; end if;
  if (select status from public.payment_requests where id=pr)<>'paid' then raise exception 'Request not paid'; end if;
  if (select payment_kind from public.deal_payments where stripe_event_id=payment_id)<>'full_payment' then raise exception 'Full payment mislabeled'; end if;
  r:=public.reconcile_checkout_payment('evt_retry_'||token,'cs_qa_'||token,pr,'pi_qa_'||token,87500,'usd','unpaid',null,null,'hosted_event_deposit',now(),true);
  if r->'payment'->>'payment_status'<>'paid' or (select count(*) from public.deal_payments where stripe_event_id=payment_id)<>1 then raise exception 'Retry regressed/duplicated payment'; end if;
  -- A second, wrong-session payment cannot overwrite the settled contract.
  r:=public.reconcile_checkout_payment('evt_wrong_'||token,'cs_wrong_'||token,pr,'pi_wrong_'||token,100,'usd','paid',null,null,'hosted_event_deposit',now(),true);
  if r->>'eligible'<>'false' or (select status from public.payment_requests where id=pr)<>'paid' then raise exception 'Wrong-session payment corrupted settled request'; end if;
  if (select count(*) from public.deal_payments where deal_id=d)<>1 then raise exception 'Wrong-session payment entered ledger'; end if;
  converted:=public.process_paid_conversion(payment_id);
  if converted->>'converted'<>'true' or converted->>'event_request_id' is null then raise exception 'Operations handoff failed: %',converted; end if;
  if converted->>'event_id' is not null then raise exception 'Unconfirmed date created a delivery event'; end if;
  converted:=public.process_paid_conversion(payment_id);
  if converted->>'duplicate'<>'true' then raise exception 'Conversion retry duplicated handoff'; end if;
  if (select count(*) from public.commercial_handoffs where source_fingerprint='paid-conversion:'||payment_id)<>1 then raise exception 'Handoff count wrong'; end if;
  request_id:=(converted->>'event_request_id')::uuid;
  select id into operator_id from public.users where role='admin' and active order by id limit 1;
  if operator_id is null then raise exception 'No active operator for authenticated handoff rehearsal'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',operator_id)::text,true);
  delivery:=public.create_hosted_event(jsonb_build_object('title','QA delivery draft','client_id',converted->>'client_id','event_type','trivia','mode','individual','settings',jsonb_build_object('max_players',25)));
  perform public.finalize_event_request_conversion(request_id,(delivery->>'id')::uuid,null);
  if (select event_id from public.client_conversions where stripe_event_id=payment_id) is distinct from (delivery->>'id')::uuid then raise exception 'Paid conversion lost delivery link'; end if;
  if (select event_id from public.commercial_handoffs where source_fingerprint='paid-conversion:'||payment_id) is distinct from (delivery->>'id')::uuid then raise exception 'Handoff lost delivery link'; end if;
  if delivery->>'status'<>'draft' then raise exception 'Rehearsal published an event'; end if;
  -- A delayed bank payment must remain unpaid until its success event.
  pr:=gen_random_uuid();
  insert into public.payment_requests(id,lead_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
  values(pr,l,'corporate_deposit','deposit',20000,20000,'usd','qa','qa-bank:'||token,'checkout_created',now()+interval '1 day','cs_bank_'||token);
  r:=public.reconcile_checkout_payment('evt_bank_'||token,'cs_bank_'||token,pr,'pi_bank_'||token,20000,'usd','unpaid',null,null,'hosted_event_deposit',now(),true);
  if r->>'eligible'<>'false' or exists(select 1 from public.deal_payments where stripe_event_id=(r->'payment'->>'id')::uuid) then raise exception 'Unpaid checkout fulfilled'; end if;
  r:=public.reconcile_checkout_payment('evt_bank_success_'||token,'cs_bank_'||token,pr,'pi_bank_'||token,20000,'usd','paid',null,null,'hosted_event_deposit',now()+interval '1 minute',true);
  if r->>'eligible'<>'true' or (r->'payment'->>'paid_at')::timestamptz<>now()+interval '1 minute' then raise exception 'Delayed payment failed'; end if;
  -- A refund that arrives before checkout prevents automatic fulfillment.
  pr:=gen_random_uuid();
  insert into public.payment_requests(id,lead_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
  values(pr,l,'corporate_deposit','deposit',20000,20000,'usd','qa','qa-refunded:'||token,'checkout_created',now()+interval '1 day','cs_refunded_'||token);
  perform public.reconcile_stripe_refund('re_first_'||token,'pi_refunded_'||token,null,20000,'usd','succeeded',null,null,now(),now(),'evt_refund_first_'||token);
  r:=public.reconcile_checkout_payment('evt_refunded_'||token,'cs_refunded_'||token,pr,'pi_refunded_'||token,20000,'usd','paid',null,null,'hosted_event_deposit',now(),true);
  if r->>'eligible'<>'false' or exists(select 1 from public.deal_payments where stripe_event_id=(r->'payment'->>'id')::uuid) then raise exception 'Already refunded payment fulfilled'; end if;
  refund_result:=public.reconcile_stripe_refund('re_qa_'||token,'pi_qa_'||token,null,10000,'usd','succeeded',null,null,now(),now(),'evt_refund_qa_'||token);
  if refund_result->>'reconciled'<>'true' or (select refund_status from public.deals where id=d)<>'partial' then raise exception 'Partial refund failed: %',refund_result; end if;
  perform public.reconcile_stripe_refund('re_qa2_'||token,'pi_qa_'||token,null,77500,'usd','succeeded',null,null,now(),now(),'evt_refund_qa2_'||token);
  if (select amount_refunded from public.deals where id=d)<>875 or (select refund_status from public.deals where id=d)<>'full' then raise exception 'Refund total wrong'; end if;
  if automation.is_qualifying_paid_hosted_event(payment_id) then raise exception 'Fully refunded payment still eligible'; end if;
  perform public.reconcile_stripe_refund('re_qa_'||token,'pi_qa_'||token,null,10000,'usd','pending',null,null,now(),now()-interval '1 hour','evt_old_'||token);
  if (select amount_refunded from public.deals where id=d)<>875 then raise exception 'Old refund regressed money'; end if;
end
$$;
rollback;
