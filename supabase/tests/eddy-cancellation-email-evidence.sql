begin;
set local role service_role;
do $$
declare p uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); n uuid:=gen_random_uuid(); token text:=gen_random_uuid()::text; r jsonb;
begin
 insert into public.prospects(id,full_name,email,source,status) values(p,'Cancellation rollback QA','cancel-'||token||'@example.invalid','manual','new');
 insert into public.prospects(id,full_name,email,source,status) values(p2,'No-show rollback QA','no-show-'||token||'@example.invalid','manual','new');
 insert into public.deals(id,prospect_id,title,stage,expected_value) values(d,p,'Cancellation QA','deposit_paid',875),(n,p2,'No-show QA','event_scheduled',875);
 r:=public.record_hosted_event_cancellation(d,'qa-owner','QA cancellation',false,50,43750);
 if r->>'recorded'<>'true' or not exists(select 1 from public.deals where id=d and stage='cancelled' and refund_eligible_amount=437.50 and refund_eligible_percent=50) then raise exception 'Cancellation bookkeeping failed';end if;
 if (select count(*) from public.tasks where fingerprint='cancellation_refund_task:'||d)<>1 then raise exception 'Refund review task missing';end if;
 r:=public.record_hosted_event_cancellation(d,'qa-owner','Retry',false,50,43750);
 if r->>'reason'<>'already_cancelled' or (select count(*) from public.tasks where fingerprint='cancellation_refund_task:'||d)<>1 then raise exception 'Cancellation retry duplicated work';end if;
 r:=public.record_hosted_event_cancellation(n,'qa-owner','QA no-show',true,0,0);
 if not exists(select 1 from public.deals where id=n and no_show and refund_eligible_amount=0) then raise exception 'No-show bookkeeping failed';end if;
 begin perform public.record_hosted_event_cancellation(gen_random_uuid(),'qa-owner','Bad',true,50,100);raise exception 'Accepted refund for no-show';exception when invalid_parameter_value then null;end;
 r:=public.record_email_delivery_evidence('qa-message-'||token,'api_accepted','resend_api','qa-accept-'||token,'resend://qa','qa-worker','{"synthetic_test":true}');
 perform public.record_email_delivery_evidence('qa-message-'||token,'api_accepted','resend_api','qa-accept-'||token,'resend://qa','qa-worker','{"synthetic_test":true}');
 if (select count(*) from public.email_delivery_evidence where provider_message_id='qa-message-'||token)<>1 then raise exception 'Acceptance retry duplicated evidence';end if;
 if exists(select 1 from public.email_delivery_evidence where provider_message_id='qa-message-'||token and evidence_stage='provider_delivered') then raise exception 'Acceptance falsely treated as delivery';end if;
 begin perform public.record_email_delivery_evidence('other-message','api_accepted','resend_api','qa-accept-'||token,'resend://qa','qa-worker','{"synthetic_test":true}');raise exception 'Conflicting replay accepted';exception when invalid_parameter_value then null;end;
 perform public.record_email_delivery_evidence('qa-message-'||token,'provider_delivered','resend_webhook','qa-webhook-'||token,'svix://qa','qa-worker','{}');
 if (select count(*) from public.email_delivery_evidence where provider_message_id='qa-message-'||token)<>2 then raise exception 'Provider delivery evidence missing';end if;
 insert into public.resend_webhook_events(svix_id,event_type,provider_message_id,raw_payload) values('qa-signed-'||token,'email.delivered','qa-trigger-'||token,'{}');
 if not exists(select 1 from public.email_delivery_evidence where provider_message_id='qa-trigger-'||token and evidence_stage='provider_delivered' and evidence_source='resend_webhook') then raise exception 'Signed webhook receipt was not captured';end if;
 if has_function_privilege('anon','public.record_hosted_event_cancellation(uuid,text,text,boolean,integer,integer)','execute') or has_function_privilege('authenticated','public.record_email_delivery_evidence(text,text,text,text,text,text,jsonb)','execute') or has_table_privilege('authenticated','public.email_delivery_evidence','select') then raise exception 'Private operations exposed';end if;
end $$;
rollback;
select 'PASS: cancellation/refund-review/no-show, retry, email acceptance/delivery distinction, evidence replay, private permissions; fixtures rolled back' evidence;
