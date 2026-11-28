begin;
create temp table qa_sale_live_result(value jsonb);
do $$
declare
 c uuid;cc uuid;l uuid:='f0001126-9800-4000-8000-000000000001';d uuid:='f0001126-9800-4000-8000-000000000002';prop uuid:='f0001126-9800-4000-8000-000000000003';pr uuid:='f0001126-9800-4000-8000-000000000004';
 p uuid;pay uuid;r jsonb;converted jsonb;hash_before text;qa_email text:='accendollc+eddy-sale-handoff-1126@gmail.com';qa_company text:='EDDY QA — Sale Handoff 1126';
begin
 assert not exists(select 1 from public.leads where email_normalized=qa_email),'QA lead already exists';
 assert not exists(select 1 from public.client_contacts where email=qa_email),'QA contact already exists';
 assert not exists(select 1 from auth.users where email=qa_email),'QA auth identity already exists';
 assert not exists(select 1 from public.companies where name=qa_company),'QA company already exists';
 select md5(jsonb_agg(to_jsonb(s) order by id)::text) into hash_before from public.system_config s;
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);execute 'set local role service_role';
 insert into public.leads(id,submission_id,name,email,email_normalized,company,team_size,preferred_event_date,event_timezone,preferred_time,occasion,lead_source,audience_type,context)
 values(l,gen_random_uuid(),'EDDY QA Sale Client',qa_email,qa_email,qa_company,'24','2030-12-17','America/New_York','14:00','EDDY QA — Simulated sale handoff','event_quiz','corporate','{"synthetic_test":true,"qa_purpose":"sale_handoff_live_20261126"}');
 p:=public.sync_inbound_lead(l);
 insert into public.deals(id,prospect_id,title,stage,outcome,expected_value,currency,next_action,next_action_due_at,source)
 values(d,p,'EDDY QA — Simulated sale','proposal_sent','open',1000,'usd','QA simulation only',now(),'qa');
 insert into public.proposals(id,deal_id,prospect_id,recipient_email,package_name,price,expires_on,subject,body_text,deposit_url,status,approved_at,approved_by,sent_at,provider_message_id)
 values(prop,d,p,qa_email,'EDDY QA — Simulated event package',1000,current_date+7,'[EDDY QA] Simulation only','No payment or email requested','https://example.invalid/qa','sent',now(),'qa',now(),'qa-no-email-sale-1126');
 insert into public.payment_requests(id,deal_id,proposal_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
 values(pr,d,prop,'office_proposal','deposit',100000,50000,'usd','qa','qa-sale-handoff-live-1126','checkout_created',now()+interval '1 day','cs_test_eddy_sale_handoff_1126');
 r:=public.reconcile_checkout_payment('evt_qa_eddy_sale_handoff_1126','cs_test_eddy_sale_handoff_1126',pr,'pi_test_eddy_sale_handoff_1126',50000,'usd','paid',null,qa_email,'hosted_event_deposit',now(),false);
 pay:=(r#>>'{payment,id}')::uuid;
 assert r->>'eligible'='false' and not automation.is_qualifying_paid_hosted_event(pay),'simulation must not qualify for production';
 update public.stripe_events set lifecycle_status='skipped',lifecycle_processed_at=now(),alert_status='sent' where id=pay;
 -- Test the internal commercial seam explicitly; production entry stays gated.
 converted:=public.process_paid_conversion_after_eligibility(pay);
 c:=(converted->>'client_id')::uuid;
 assert converted->>'converted'='true' and c is not null and converted->>'event_id' is null,'QA new-client conversion failed';
 select id into cc from public.client_contacts where client_id=c and email=qa_email;
 assert cc is not null,'QA portal contact missing';
 assert (select name=qa_company from public.clients where id=c),'QA resolved a different company/client';
 update public.clients set metadata=coalesce(metadata,'{}')||'{"synthetic_test":true,"qa_purpose":"sale_handoff_live_20261126"}'::jsonb where id=c;
 assert not exists(select 1 from public.deal_payments where stripe_event_id=pay),'unexpected live-mode ledger attribution';
 -- Explicitly simulated ledger input for portal display; receipt remains non-live.
 insert into public.deal_payments(deal_id,stripe_event_id,amount,currency,payment_kind,paid_at) values(d,pay,500,'usd','deposit',now());
 assert exists(select 1 from public.event_requests where id=(converted->>'event_request_id')::uuid and preferred_date='2030-12-17' and preferred_time='14:00'),'preferred date/time not retained';
 execute 'reset role';
 assert hash_before=(select md5(jsonb_agg(to_jsonb(s) order by id)::text) from public.system_config s),'operating controls changed';
 insert into qa_sale_live_result values(jsonb_build_object('client_id',c,'contact_id',cc,'lead_id',l,'prospect_id',p,'company_id',(select company_id from public.clients where id=c),'deal_id',d,'proposal_id',prop,'payment_request_id',pr,'stripe_event_id',pay,'conversion',converted,'owned_email',qa_email,'config_hash',hash_before,'receipt_livemode',false,'lifecycle_status','skipped','explicit_simulated_ledger',true,'stripe_api_calls',0,'emails_sent',0));
end $$;
select value as fixture from qa_sale_live_result;
commit;
