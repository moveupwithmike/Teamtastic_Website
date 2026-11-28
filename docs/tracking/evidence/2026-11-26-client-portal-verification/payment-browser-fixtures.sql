begin;
do $$declare c uuid:='f1920b44-52ca-49e5-aa1f-8e3b608065b1'; d uuid; s uuid; label text; i integer;amount integer;begin
 for i in 1..4 loop
 label:=case i when 1 then 'EDDY QA — Unpaid simulation' when 2 then 'EDDY QA — Deposit simulation' when 3 then 'EDDY QA — Paid simulation' else 'EDDY QA — Refund simulation' end;
 d:=('f0001126-3000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
 insert into public.deals(id,client_id,title,stage,outcome,currency,source,metadata,amount_refunded) values(d,c,label,'proposal_sent','open','usd','qa_portal_simulation','{"synthetic_test":true,"qa_purpose":"client_portal_20261126"}',case when i=4 then 1000 else 0 end);
 insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence) values('deal',d,'test_qa','Owner-authorised portal payment-display simulation, no Stripe API','codex','{}');
 insert into public.proposals(deal_id,recipient_email,package_name,price,expires_on,deposit_url,subject,body_text,status,approved_at,approved_by,metadata) values(d,'portal-qa@example.invalid',label,1000,current_date+7,'https://example.invalid/no-payment',label,'Synthetic display test. No payment requested.','approved',now(),'qa_simulation','{"synthetic_test":true,"qa_purpose":"client_portal_20261126"}');
 if i>1 then
 amount:=case when i=2 then 500 else 1000 end;
 s:=('f0001126-4000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
 insert into public.stripe_events(id,stripe_event_id,stripe_session_id,amount_total,currency,payment_status,product_key,paid_at,matched,alert_status,lifecycle_status,livemode) values(s,'evt_QA_PORTAL_1126_'||i,'cs_QA_PORTAL_1126_'||i,amount*100,'usd','paid','qa_portal_simulation',now(),true,'suppressed_test','skipped',false);
 insert into public.deal_payments(deal_id,stripe_event_id,amount,currency,payment_kind,paid_at) values(d,s,amount,'usd',case when i=2 then 'deposit' else 'full_payment' end,now());
 end if;
 end loop;
end $$;
commit;
select 'Created four QA payment display states, livemode false and skipped automation; no Stripe API' result;
