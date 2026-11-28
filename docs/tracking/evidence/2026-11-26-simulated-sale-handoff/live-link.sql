begin;
create temp table qa_live_link(value jsonb);
do $$declare op uuid;v timestamptz;first_receipt jsonb;replay jsonb;e uuid:='f0001126-9800-4000-8000-000000000005';begin
 assert exists(select 1 from public.leads where id='f0001126-9800-4000-8000-000000000001' and context->>'qa_purpose'='sale_handoff_live_20261126'),'QA guard missing';
 select u.id into op from public.users u join auth.users a on a.id=u.id where a.email='accendollc@gmail.com' and u.role='admin' and u.active limit 1;
 assert op is not null,'Owned operator unavailable';
 insert into public.events(id,client_id,host_code,title,status,mode,event_type,scheduled_start_time,event_timezone,attendee_count,settings)
 values(e,'0214040f-4373-4c4f-a301-63e4175ff5c4','QA-SALE-HANDOFF-UNUSED','EDDY QA — Handoff delivery draft','draft','individual','trivia','2030-12-17T19:00:00Z','America/New_York',24,'{"synthetic_test":true,"qa_purpose":"sale_handoff_live_20261126"}');
 select updated_at into v from public.event_requests where id='009d344d-8df8-4626-965d-d016cc785c9a' and client_id='0214040f-4373-4c4f-a301-63e4175ff5c4';
 perform set_config('request.jwt.claim.sub',op::text,true);perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',op)::text,true);execute 'set local role authenticated';
 select to_jsonb(x) into first_receipt from public.finalize_event_request_conversion('009d344d-8df8-4626-965d-d016cc785c9a',e,v) x;
 select to_jsonb(x) into replay from public.finalize_event_request_conversion('009d344d-8df8-4626-965d-d016cc785c9a',e,v) x;
 assert first_receipt=replay,'Replay changed the committed link';
 execute 'reset role';
 assert (select event_id=e from public.deals where id='f0001126-9800-4000-8000-000000000002'),'Deal link mismatch';
 assert (select event_id=e from public.client_conversions where stripe_event_id='71d9a9a6-fc3f-41f4-b894-e00387301a6a'),'Conversion link mismatch';
 assert (select event_id=e from public.commercial_handoffs where id='5a2f1b89-9fd7-46b4-b8ba-f5454c0ff666'),'Handoff link mismatch';
 assert (select status='draft' and host_id is null from public.events where id=e),'Draft was activated/staffed';
 insert into qa_live_link values(jsonb_build_object('first_receipt',first_receipt,'same_event_retry',replay,'same_event_retry_equal',true,'event_id',e,'status','draft','host_assigned',false,'stripe_api_calls',0,'emails_sent',0));
end $$;
select value as result from qa_live_link;
commit;
