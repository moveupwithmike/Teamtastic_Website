-- Simulated sale handoff only. No Stripe API, host, player or gameplay calls.
-- All synthetic financial flags, identities, commercial rows and draft events roll back.
begin;
create temp table qa_sale_results(value jsonb);
do $$
declare
 l uuid:='f0001129-7900-4000-8000-000000000001'; p uuid; d uuid:='f0001129-7900-4000-8000-000000000004'; proposal uuid:='f0001129-7900-4000-8000-000000000005'; pr uuid:='f0001129-7900-4000-8000-000000000006';
 buyer uuid:=gen_random_uuid(); operator_id uuid:=gen_random_uuid(); foreign_client uuid:=gen_random_uuid();
 e uuid:=gen_random_uuid(); other_event uuid:=gen_random_uuid(); foreign_event uuid:=gen_random_uuid();
 token text:=replace(gen_random_uuid()::text,'-',''); email text; payment_id uuid; r jsonb; converted jsonb; replay jsonb; summary jsonb;
   comm_event uuid:=gen_random_uuid(); recap_event uuid:=gen_random_uuid(); attendee uuid:=gen_random_uuid(); communication uuid:=gen_random_uuid(); feedback_receipt jsonb; recap jsonb; feedback_row record; denied boolean;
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
 values(l,gen_random_uuid(),'EDDY QA Step4 Sale',email,email,'EDDY QA Step4 Sale '||token,'24','2030-12-17','America/Los_Angeles','afternoon','event_quiz','corporate','{"synthetic_test":true}');
 p:=public.sync_inbound_lead(l);
 insert into public.deals(id,prospect_id,title,stage,outcome,expected_value,currency,next_action,next_action_due_at,source)
 values(d,p,'EDDY QA simulated sale','proposal_sent','open',1000,'usd','QA payment rehearsal',now(),'qa');
 insert into public.proposals(id,deal_id,prospect_id,recipient_email,package_name,price,expires_on,subject,body_text,deposit_url,status,approved_at,approved_by,sent_at,provider_message_id)
 values(proposal,d,p,email,'EDDY QA package',1000,current_date+7,'EDDY QA','Synthetic only','https://example.invalid/qa','sent',now(),'qa',now(),'qa-provider-'||token);
 insert into public.payment_requests(id,deal_id,proposal_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
 values(pr,d,proposal,'office_proposal','full_payment',100000,100000,'usd','qa','qa-handoff:'||token,'checkout_created',now()+interval '1 day','cs_qa_handoff_'||token);
 -- true is a fabricated receipt flag inside this rollback transaction, never a real Stripe charge.
 r:=public.reconcile_checkout_payment('evt_qa_handoff_'||token,'cs_qa_handoff_'||token,pr,'pi_qa_handoff_'||token,100000,'usd','paid',null,'different-payer-'||token||'@example.invalid','hosted_event_deposit',now(),true);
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
 assert summary#>>'{payments,0,status}'='paid' and (summary#>>'{payments,0,amount_paid}')::numeric=1000 and (summary#>>'{payments,0,remaining_amount}')::numeric=0,'client payment summary incorrect';
 assert summary#>>'{payments,0,can_pay_deposit}'='false','client offered second deposit';
 date_ok:=summary#>>'{requests,0,preferred_date}'='2030-12-17' and summary#>>'{requests,0,preferred_time}'='afternoon' and summary#>>'{requests,0,timezone}'='America/Los_Angeles';
 begin perform public.finalize_event_request_conversion(req,e,null);exception when insufficient_privilege then client_denied:=true;end;
 execute 'reset role';
 insert into public.events(id,client_id,host_code,title,status,mode,scheduled_start_time,event_timezone,settings) values
 (e,c,'QA-SALE-DRAFT-'||token,'EDDY QA linked draft','draft','individual','2030-12-17T22:00:00Z','America/Los_Angeles','{"synthetic_test":true}'),
 (other_event,c,'QA-SALE-OTHER-'||token,'EDDY QA conflict draft','draft','individual','2030-12-18T22:00:00Z','America/Los_Angeles','{"synthetic_test":true}');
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
 -- Continue client-only preparation and post-event contracts. No player/round/submission/Host writes.
 insert into public.events(id,client_id,host_code,title,status,mode,scheduled_start_time,event_timezone,settings)
 values(recap_event,c,'QA-JOURNEY-RECAP-'||token,'EDDY QA completed-result input','completed','individual','2026-11-25T22:00:00Z','America/Los_Angeles','{"synthetic_test":true,"qa_purpose":"step4_acceptance_1129"}');
 insert into public.event_feedback(event_id,rating,would_recommend,answers) values(recap_event,5,true,'{}'),(recap_event,3,false,'{}');
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer)::text,true);execute 'set local role authenticated';
 insert into public.event_attendees(id,event_id,client_id,created_by_contact_id,name,email) values(attendee,e,c,(select id from public.client_contacts where client_id=c and user_id=buyer limit 1),'EDDY QA attendee','qa-attendee-'||token||'@example.invalid');
 assert (select count(*)=1 from public.event_attendees where id=attendee),'own attendee not readable';
 assert not exists(select 1 from public.events where id=foreign_event),'foreign client event leaked';
 denied:=false;begin
 insert into public.event_communications(id,event_id,client_id,created_by_contact_id,communication_type,subject,message,recipients,scheduled_for,status)
 values(communication,e,c,(select id from public.client_contacts where client_id=c and user_id=buyer limit 1),'invitation','[EDDY QA] draft only','No delivery requested',array['qa-attendee-'||token||'@example.invalid'],now()+interval '10 years','scheduled');
 exception when insufficient_privilege then denied:=true;end;
 assert denied,'draft-event invitation was not blocked';
 execute 'reset role';
 insert into public.events(id,client_id,host_code,code,title,status,mode,scheduled_start_time,event_timezone,settings)
 values(comm_event,c,'QA-PREPARED-'||token,'EDDYQAONLY','EDDY QA preconfirmed communication input','scheduled','individual','2030-12-17T22:00:00Z','America/Los_Angeles','{"synthetic_test":true,"qa_purpose":"step4_acceptance_1129"}');
 insert into public.event_attendees(event_id,client_id,name,email) values(comm_event,c,'EDDY QA prepared attendee','qa-attendee-'||token||'@example.invalid');
 execute 'set local role authenticated';
 insert into public.event_communications(id,event_id,client_id,created_by_contact_id,communication_type,subject,message,recipients,scheduled_for,status)
 values(communication,comm_event,c,(select id from public.client_contacts where client_id=c and user_id=buyer limit 1),'invitation','[EDDY QA] draft only','No delivery requested',array['qa-attendee-'||token||'@example.invalid'],now()+interval '10 years','scheduled');
 update public.event_communications set status='cancelled' where id=communication and status='scheduled';
 assert (select status='cancelled' and sent_at is null from public.event_communications where id=communication),'communication did not remain unsent';
 recap:=public.get_client_event_recap(recap_event);
 assert (recap->>'event_id')::uuid=recap_event and recap->>'participant_count'='0','client recap identity/count wrong';
 assert recap->>'standings' is null and recap->>'accuracy_percentage' is null,'missing gameplay results invented';
 denied:=false;begin perform public.get_client_event_recap(foreign_event);exception when insufficient_privilege then denied:=true;end;
 assert denied,'foreign recap allowed';
 feedback_receipt:=public.submit_event_feedback(recap_event,null,4,null,'{"word":"QA-private","source":"step4_acceptance_1129"}');
 assert feedback_receipt->>'status'='succeeded','own client feedback failed';
 assert public.submit_event_feedback(recap_event,null,5,true,'{}')=feedback_receipt,'feedback replay duplicated';
 select * into feedback_row from public.get_client_event_feedback_summaries(array[recap_event]);
 assert feedback_row.response_count=3 and feedback_row.average_rating=4 and feedback_row.recommend_percentage=50,'feedback aggregates wrong';
 assert not exists(select 1 from public.event_feedback where event_id=recap_event),'individual feedback exposed';
 execute 'reset role';
 assert not exists(select 1 from public.players where event_id in(e,recap_event)),'gameplay fixture unexpectedly required';
 assert not exists(select 1 from public.event_host_assignments where event_id in(e,recap_event)),'Host unexpectedly assigned';
 insert into qa_sale_results values(jsonb_build_object('own_attendee_preparation',true,'draft_invitation_correctly_blocked',true,'invitation_scheduled_then_cancelled_unsent',true,'foreign_event_and_recap_denied',true,'completed_fixture_no_gameplay',true,'missing_recap_results_not_fabricated',true,'feedback_submit_replay_averages_privacy',true));
 assert hash_before=(select md5(jsonb_agg(to_jsonb(s) order by id)::text) from public.system_config s),'operating controls changed';
 insert into qa_sale_results values(jsonb_build_object('paid_contract_and_payer_attribution',true,'single_client_request_and_handoff',true,'payment_retry_no_duplicate_revenue',true,'test_mode_receipt_not_production_eligible',true,'client_full_payment_no_balance_or_second_deposit',true,'preferred_date_time_visible',coalesce(date_ok,false),'ordinary_client_finalize_denied',client_denied,'foreign_event_denied',foreign_denied,'stale_version_denied',stale_denied,'same_event_finalize_retry_safe',retry_ok,'different_event_relink_denied',conflict_denied,'all_links_match_one_draft',true,'no_host_players_or_gameplay',true,'controls_unchanged',true));
end $$;
select value as checks from qa_sale_results;
do $check$ begin
 assert not exists(select 1 from qa_sale_results q cross join lateral jsonb_each(q.value) v where v.value <> 'true'::jsonb),'a journey check returned false';
end $check$;
rollback;
select jsonb_build_object('all_journey_assertions_passed',true,'all_test_data_rolled_back',true,'config_hash',(select md5(to_jsonb(c)::text) from public.system_config c),'remaining_synthetic_leads',(select count(*) from public.leads where id='f0001129-7900-4000-8000-000000000001')) as verified;
