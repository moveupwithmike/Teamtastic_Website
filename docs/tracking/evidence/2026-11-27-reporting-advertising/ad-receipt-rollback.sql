begin;
do $$
declare c uuid; r uuid; changed uuid; receipt uuid:=gen_random_uuid();
begin
 insert into public.advertising_campaign_controls(platform,name,external_campaign_id,external_budget_id,daily_budget_cents,hard_daily_cap_cents,status,write_enabled) values('google_ads','[EDDY QA] receipt storage only','222','333',1000,1500,'paused',false) returning id into c;
 insert into public.eddie_action_receipts(id,actor_email,action_type,action_payload) values(receipt,'eddy-qa-storage','set_ad_campaign_status','{"synthetic_test":true}');
 insert into public.advertising_control_requests(receipt_id,campaign_control_id,requested_status,requested_by,daily_budget_cents,hard_daily_cap_cents,status) values(receipt,c,'paused','eddy-qa-storage',1000,1500,'processing') returning id into r;
 update public.advertising_control_requests set status='completed',provider_result='{"synthetic_test":true,"no_provider_called":true}',completed_at=now() where id=r and status='processing' returning id into changed;
 if changed is null then raise exception 'completion receipt missing'; end if;
 changed:=null;
 update public.advertising_control_requests set status='completed' where id=r and status='processing' returning id into changed;
 if changed is not null then raise exception 'completed request replayed'; end if;
 if (select write_enabled from public.advertising_campaign_controls where id=c) then raise exception 'QA write flag on'; end if;
end $$;
rollback;
select jsonb_build_object('pass',true,'controls',(select count(*) from public.advertising_campaign_controls),'requests',(select count(*) from public.advertising_control_requests),'config_unchanged',(select md5(jsonb_agg(to_jsonb(s) order by id)::text) from public.system_config s)='23b51ca78390989a6b4688d82044e10d') as qa_receipt_storage;
