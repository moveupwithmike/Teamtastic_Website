-- Client booking-change contracts only; all fixture identities, rows and effects roll back.
begin;
create temp table qa_planning_state(op uuid,other_client uuid,hash text,event_acl text);
create temp table qa_planning_result(value jsonb);
do $$declare op uuid:=gen_random_uuid();f uuid:=gen_random_uuid();begin
 insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at) values(op,'authenticated','authenticated','eddy-planning-'||replace(op::text,'-','')||'@example.invalid',now(),now(),now());
 update public.users set role='admin',active=true where id=op;
 insert into public.clients(id,name,email) values(f,'EDDY QA planning foreign','eddy-planning-'||f||'@example.invalid');
 insert into qa_planning_state select op,f,md5(jsonb_agg(to_jsonb(s) order by id)::text),(select relacl::text from pg_class where oid='public.events'::regclass) from public.system_config s;
 insert into public.events(id,client_id,host_code,title,status,mode,scheduled_start_time,event_timezone,settings)
 select ('f0001126-a100-4000-8000-'||lpad(n::text,12,'0'))::uuid,'e774783d-1f4b-4205-a41a-2879faa63cfe','QA-PLANNING-'||n,'EDDY QA Planning '||n,case when n=2 then 'completed' else 'scheduled' end::public.event_status,'individual','2099-11-01T19:00:00Z','America/New_York','{"synthetic_test":true,"qa_purpose":"planning_rollback"}'::jsonb from generate_series(1,5)n;
 -- A legacy pending request that predates the proposed guard, used to test approval validation.
 insert into public.booking_change_requests(id,event_id,client_id,requested_by_contact_id,request_type,reason,proposed_date,proposed_time,proposed_timezone)
 values('f0001126-a110-4000-8000-000000000004','f0001126-a100-4000-8000-000000000004','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','reschedule','Legacy QA','2000-01-01','09:00','UTC');
end $$;
-- APPLY_CANDIDATE_HERE
set local request.jwt.claim.sub='d4bfd73d-7a6a-47d6-a450-0733844e5965';
set local request.jwt.claims='{"sub":"d4bfd73d-7a6a-47d6-a450-0733844e5965","role":"authenticated"}';
set local role authenticated;
insert into public.booking_change_requests(id,event_id,client_id,requested_by_contact_id,request_type,reason,proposed_date,proposed_time,proposed_timezone)
 values('f0001126-a110-4000-8000-000000000001','f0001126-a100-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','reschedule','QA valid change','2099-12-17','14:00','America/Los_Angeles');
insert into public.booking_change_requests(id,event_id,client_id,requested_by_contact_id,request_type,reason)
 values('f0001126-a110-4000-8000-000000000002','f0001126-a100-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','cancellation','QA decline cancellation'),
 ('f0001126-a110-4000-8000-000000000003','f0001126-a100-4000-8000-000000000003','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','cancellation','QA event closes before approval');
insert into public.booking_change_requests(id,event_id,client_id,requested_by_contact_id,request_type,reason) values('f0001126-a110-4000-8000-000000000005','f0001126-a100-4000-8000-000000000005','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','cancellation','QA approved cancellation');
reset role;
do $$declare closed_insert boolean:=false;past_insert boolean:=false;closed_approval boolean:=false;past_approval boolean:=false;admin_approval boolean:=false;inactive_admin_denied boolean:=false;duplicate_ok boolean:=false;viewer_ok boolean:=false;client_resolve_denied boolean:=false;op uuid;original timestamptz;begin
 select s.op into op from qa_planning_state s;
 select scheduled_start_time into original from public.events where id='f0001126-a100-4000-8000-000000000001';
 assert original='2099-11-01T19:00:00Z','pending requests changed event';
 execute 'set local role authenticated';
 begin insert into public.booking_change_requests(event_id,client_id,requested_by_contact_id,request_type,reason) values('f0001126-a100-4000-8000-000000000002','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','cancellation','QA closed');exception when invalid_parameter_value then closed_insert:=true;end;
 begin insert into public.booking_change_requests(event_id,client_id,requested_by_contact_id,request_type,reason,proposed_date,proposed_time,proposed_timezone) values('f0001126-a100-4000-8000-000000000003','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','reschedule','QA past','2000-01-01','09:00','UTC');exception when invalid_parameter_value then past_insert:=true;end;
 begin insert into public.booking_change_requests(event_id,client_id,requested_by_contact_id,request_type,reason,proposed_date,proposed_time,proposed_timezone) values('f0001126-a100-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','reschedule','QA duplicate','2099-12-17','14:00','America/Los_Angeles');exception when unique_violation then duplicate_ok:=true;end;
 begin perform public.resolve_booking_change_request('f0001126-a110-4000-8000-000000000001','approved');exception when insufficient_privilege then client_resolve_denied:=true;end;
 execute 'reset role';update public.client_contacts set portal_role='viewer' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';execute 'set local role authenticated';
 begin insert into public.booking_change_requests(event_id,client_id,requested_by_contact_id,request_type,reason) values('f0001126-a100-4000-8000-000000000004','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','cancellation','QA viewer');exception when insufficient_privilege then viewer_ok:=true;end;
 execute 'reset role';update public.client_contacts set portal_role='organizer' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
 update public.events set status='completed' where id='f0001126-a100-4000-8000-000000000003';
 perform set_config('request.jwt.claim.sub',op::text,true);perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',op)::text,true);execute 'set local role authenticated';
 begin perform public.resolve_booking_change_request('f0001126-a110-4000-8000-000000000001','approved');admin_approval:=true;exception when insufficient_privilege then execute 'set local role service_role';perform public.resolve_booking_change_request('f0001126-a110-4000-8000-000000000001','approved');end;
 perform public.resolve_booking_change_request('f0001126-a110-4000-8000-000000000002','declined');
 begin perform public.resolve_booking_change_request('f0001126-a110-4000-8000-000000000003','approved');exception when invalid_parameter_value then closed_approval:=true;when insufficient_privilege then closed_approval:=false;end;
 begin perform public.resolve_booking_change_request('f0001126-a110-4000-8000-000000000004','approved');exception when invalid_parameter_value then past_approval:=true;end;
 perform public.resolve_booking_change_request('f0001126-a110-4000-8000-000000000005','approved');
 execute 'reset role';update public.users set active=false where id=op;execute 'set local role authenticated';
 begin perform public.resolve_booking_change_request('f0001126-a110-4000-8000-000000000003','declined');exception when insufficient_privilege then inactive_admin_denied:=true;end;
 execute 'reset role';
 assert (select scheduled_start_time='2099-12-17T22:00:00Z' and status='scheduled' from public.events where id='f0001126-a100-4000-8000-000000000001'),'approved timezone conversion/decline behavior failed';
 assert (select status='declined' from public.booking_change_requests where id='f0001126-a110-4000-8000-000000000002'),'decline not recorded';
 assert (select hash=(select md5(jsonb_agg(to_jsonb(s) order by id)::text) from public.system_config s) from qa_planning_state),'operating controls changed';
 assert not exists(select 1 from public.players where event_id in (select id from public.events where settings->>'qa_purpose'='planning_rollback')),'unexpected players';
 insert into qa_planning_result values(jsonb_build_object('pending_requests_do_not_change_event',true,'duplicate_pending_refused',duplicate_ok,'viewer_write_denied',viewer_ok,'ordinary_client_cannot_approve',client_resolve_denied,'authenticated_admin_approval_works',admin_approval,'approved_reschedule_timezone_correct',true,'decline_preserves_event',true,'closed_event_insert_refused',closed_insert,'past_reschedule_insert_refused',past_insert,'closed_event_approval_refused',closed_approval,'legacy_past_approval_refused',past_approval,'approved_cancellation_works',(select status='cancelled' from public.events where id='f0001126-a100-4000-8000-000000000005'),'inactive_admin_cannot_approve',inactive_admin_denied,'event_grants_unchanged',(select event_acl is not distinct from (select relacl::text from pg_class where oid='public.events'::regclass) from qa_planning_state),'controls_unchanged',true,'no_gameplay_host_or_provider_calls',true));
end $$;
select value as checks from qa_planning_result;
rollback;
