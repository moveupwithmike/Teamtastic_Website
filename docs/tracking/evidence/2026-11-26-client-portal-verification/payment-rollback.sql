-- Uses real service-role contracts; rolls back all commercial/operations data.
begin;
set local request.jwt.claims='{"role":"service_role"}';
set local role service_role;
do $$
declare
  l uuid:=gen_random_uuid(); p uuid; d uuid:=gen_random_uuid(); pr uuid:=gen_random_uuid(); prop uuid:=gen_random_uuid();
  token text:=replace(gen_random_uuid()::text,'-',''); r jsonb; converted jsonb; payment_id uuid; refund_result jsonb; operator_id uuid; delivery jsonb; request_id uuid; c uuid:=gen_random_uuid(); buyer uuid; summary jsonb; direct_payment uuid; direct_request uuid:=gen_random_uuid(); direct_conversion uuid:=gen_random_uuid();
begin
  execute 'reset role';
  buyer:=gen_random_uuid(); insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at) values(buyer,'authenticated','authenticated','portal-isolation-'||token||'@example.invalid',now(),now(),now()); update public.users set role='client' where id=buyer;
  execute 'set local role service_role';
  insert into public.clients(id,name,email) values(c,'Portal event summary QA','client-'||token||'@example.invalid');
  insert into public.client_contacts(client_id,user_id,name,email,portal_role) values(c,buyer,'Summary QA','buyer-'||token||'@example.invalid','client_admin');

  insert into public.leads(id,submission_id,name,email,email_normalized,company,team_size,preferred_event_date,event_timezone,preferred_time,lead_source,audience_type,context)
  values(l,gen_random_uuid(),'Payment recovery QA','qa-'||token||'@example.invalid','qa-'||token||'@example.invalid','QA '||token,'25','2026-12-17','America/New_York','14:00','event_quiz','corporate','{"synthetic_test":true}');
  p:=public.sync_inbound_lead(l);
  insert into public.deals(id,prospect_id,title,stage,outcome,expected_value,currency,client_id,next_action,next_action_due_at,source)
  values(d,p,'QA hosted event','proposal_sent','open',1000,'usd',c,'Await approved payment',now(),'qa');
  insert into public.proposals(id,deal_id,prospect_id,recipient_email,package_name,price,expires_on,subject,body_text,deposit_url,status,approved_at,approved_by,sent_at,provider_message_id)
  values(prop,d,p,'qa-'||token||'@example.invalid','Hosted game show',1000,current_date+7,'QA','QA','https://example.invalid/qa','sent',now(),'qa',now(),'qa-provider-'||token);
  insert into public.payment_requests(id,deal_id,proposal_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
  values(pr,d,prop,'office_proposal','deposit',100000,50000,'usd','qa','qa:'||token,'checkout_created',now()+interval '1 day','cs_qa_'||token);

  insert into public.event_requests(client_id,title,status,contact_email) values(c,'Requested event QA','pending','qa-'||token||'@example.invalid');
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);
  execute 'set local role authenticated';
  summary:=public.get_client_portal_summary();
  if summary->>'client_id' is distinct from c::text or summary#>>'{payments,0,status}' is distinct from 'awaiting_payment' or summary#>>'{payments,0,can_pay_deposit}' is distinct from 'true' then raise exception 'Unpaid proposal status wrong: %',summary;end if;
  if jsonb_array_length(summary->'requests')<>1 or summary::text like '%stripe_checkout_session_id%' then raise exception 'Request missing or secrets leaked';end if;
  execute 'reset role'; execute 'set local role service_role';
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  r:=public.reconcile_checkout_payment('evt_summary_'||token,'cs_qa_'||token,pr,'pi_summary_'||token,50000,'usd','paid',null,null,'hosted_event_deposit',now(),true);
  if r->>'eligible' is distinct from 'true' then raise exception 'Deposit fixture failed: %',r;end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);execute 'set local role authenticated';summary:=public.get_client_portal_summary();
  if summary#>>'{payments,0,status}' is distinct from 'deposit_received' or (summary#>>'{payments,0,amount_paid}')::numeric<>500 or (summary#>>'{payments,0,remaining_amount}')::numeric<>500 or summary#>>'{payments,0,can_pay_deposit}' is distinct from 'false' then raise exception 'Deposit/balance wrong: %',summary;end if;
  execute 'reset role';execute 'set local role service_role';perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  insert into public.payment_requests(id,deal_id,proposal_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id) values(gen_random_uuid(),d,prop,'office_proposal','full_payment',100000,50000,'usd','qa','qa-balance:'||token,'checkout_created',now()+interval '1 day','cs_balance_'||token) returning id into pr;
  perform public.reconcile_checkout_payment('evt_balance_'||token,'cs_balance_'||token,pr,'pi_balance_'||token,50000,'usd','paid',null,null,'hosted_event_deposit',now(),true);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);execute 'set local role authenticated';summary:=public.get_client_portal_summary();
  if summary#>>'{payments,0,status}' is distinct from 'paid' or (summary#>>'{payments,0,remaining_amount}')::numeric<>0 then raise exception 'Full balance not reflected: %',summary;end if;
  execute 'reset role';execute 'set local role service_role';perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  perform public.reconcile_stripe_refund('re_summary_'||token,'pi_summary_'||token,null,20000,'usd','succeeded',null,null,now(),now(),'evt_refund_summary_'||token);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);execute 'set local role authenticated';summary:=public.get_client_portal_summary();
  if summary#>>'{payments,0,status}' is distinct from 'partially_refunded' or summary#>>'{payments,0,remaining_amount}' is not null then raise exception 'Refund incorrectly became payment due: %',summary;end if;
  execute 'reset role';execute 'set local role service_role';perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  perform public.reconcile_stripe_refund('re_summary_rest_'||token,'pi_summary_'||token,null,30000,'usd','succeeded',null,null,now(),now(),'evt_refund_rest_'||token);
  perform public.reconcile_stripe_refund('re_balance_full_'||token,'pi_balance_'||token,null,50000,'usd','succeeded',null,null,now(),now(),'evt_balance_refund_'||token);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);execute 'set local role authenticated';summary:=public.get_client_portal_summary();
  if summary#>>'{payments,0,status}' is distinct from 'refunded' or (summary#>>'{payments,0,amount_refunded}')::numeric<>1000 or summary#>>'{payments,0,remaining_amount}' is not null then raise exception 'Full refund state incorrect: %',summary;end if;

  execute 'reset role';execute 'set local role service_role';perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  insert into public.payment_requests(id,lead_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id) values(direct_request,l,'corporate_deposit','deposit',20000,20000,'usd','qa','qa-direct:'||token,'checkout_created',now()+interval '1 day','cs_direct_'||token);
  r:=public.reconcile_checkout_payment('evt_direct_'||token,'cs_direct_'||token,direct_request,'pi_direct_'||token,20000,'usd','paid',null,null,'hosted_event_deposit',now(),true);direct_payment:=(r#>>'{payment,id}')::uuid;
  insert into public.client_conversions(id,stripe_event_id,lead_id,prospect_id,client_id,status,amount,currency,decision) values(direct_conversion,direct_payment,l,p,c,'needs_event_details',200,'usd','{}');
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);execute 'set local role authenticated';summary:=public.get_client_portal_summary();
  if not exists(select 1 from jsonb_array_elements(summary->'payments') x where (x->>'amount_paid')::numeric=200 and x->>'status'='deposit_received' and x->>'total_amount' is null and x->>'remaining_amount' is null) then raise exception 'Unknown contract total guessed from deposit: %',summary;end if;
  execute 'reset role';execute 'set local role service_role';perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  update public.client_contacts set portal_role='viewer' where client_id=c and user_id=buyer;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);execute 'set local role authenticated';summary:=public.get_client_portal_summary();
  if summary->>'can_view_payments' is distinct from 'false' or jsonb_array_length(summary->'payments')<>0 or jsonb_array_length(summary->'requests')<>1 then raise exception 'Viewer financial privacy failed: %',summary;end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',gen_random_uuid(),'user_metadata',jsonb_build_object('role','admin'))::text,true);
  begin perform public.get_client_portal_summary();raise exception 'Unlinked account read client finances';exception when insufficient_privilege then null;end;
  if has_function_privilege('anon','public.get_client_portal_summary()','execute') then raise exception 'Anonymous billing access';end if;
end $$;
rollback;
select 'PASS: pending request, unpaid/deposit/full/refund states, no repeat deposit, unknown total preserved, account isolation; all fixtures rolled back' as evidence;

