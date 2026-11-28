-- Client-only repeat booking contract. All synthetic data and side effects roll back.
begin;
insert into public.events(id,client_id,host_code,title,status,mode,scheduled_start_time,event_timezone,attendee_count,event_type,settings)
values('f0001126-9500-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','QA-REPEAT-UNUSED','EDDY QA — Repeat booking source','completed','individual','2026-11-25T19:00:00Z','America/New_York',24,'trivia','{"synthetic_test":true,"qa_purpose":"client_repeat_rollback"}');
select set_config('request.jwt.claim.sub','d4bfd73d-7a6a-47d6-a450-0733844e5965',true);
select set_config('request.jwt.claims','{"sub":"d4bfd73d-7a6a-47d6-a450-0733844e5965","role":"authenticated"}',true);
set local role authenticated;
insert into public.client_saved_event_packages(id,client_id,created_by_contact_id,name,event_type,participants_count,source_event_id)
values('f0001126-9510-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','EDDY QA — Repeat package','trivia',24,'f0001126-9500-4000-8000-000000000001');
insert into public.event_requests(id,client_id,requested_by_contact_id,title,event_type,preferred_date,preferred_time,participants_count,duration_hours,contact_name,contact_email)
values('f0001126-9520-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','EDDY QA — Repeat request','team_building','2030-06-15','09:00',24,1.5,'QA Client','accendollc+eddy-client-1126@gmail.com');
create temp table qa_repeat_copy as select public.duplicate_client_event('f0001126-9500-4000-8000-000000000001','EDDY QA — New draft','2030-06-15T13:00:00Z') as id;
do $$ begin
 assert exists(select 1 from public.client_saved_event_packages where id='f0001126-9510-4000-8000-000000000001' and participants_count=24);
 assert exists(select 1 from public.event_requests where id='f0001126-9520-4000-8000-000000000001' and duration_hours=1.5 and preferred_date='2030-06-15' and preferred_time='09:00');
 assert exists(select 1 from public.events where id=(select id from qa_repeat_copy) and status='draft' and attendee_count=24 and scheduled_start_time='2030-06-15T13:00:00Z' and host_id is null);
 begin
 perform public.duplicate_client_event('f0001126-9500-4000-8000-000000000001','EDDY QA invalid','2020-01-01');raise exception 'past copy accepted';
 exception when invalid_parameter_value then null;end;
end $$;
reset role;
do $$ declare copied uuid; begin
 select id into copied from qa_repeat_copy;
 assert not exists(select 1 from public.players where event_id=copied);
 assert not exists(select 1 from public.event_attendees where event_id=copied);
 assert not exists(select 1 from public.event_host_assignments where event_id=copied);
 assert not exists(select 1 from public.event_feedback where event_id=copied);
 assert not exists(select 1 from public.event_requests where converted_event_id=copied);
 assert exists(select 1 from public.events original join public.events copy on copy.id=copied where original.id='f0001126-9500-4000-8000-000000000001' and original.host_code<>copy.host_code and original.code is distinct from copy.code);
end $$;
update public.client_contacts set portal_role='viewer' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
set local role authenticated;
do $$ begin
 assert exists(select 1 from public.client_saved_event_packages where id='f0001126-9510-4000-8000-000000000001');
 begin
 perform public.duplicate_client_event('f0001126-9500-4000-8000-000000000001','EDDY QA denied','2030-06-15T13:00:00Z');raise exception 'viewer duplicated';
 exception when insufficient_privilege then null;end;
 delete from public.client_saved_event_packages where id='f0001126-9510-4000-8000-000000000001';
 assert found=false,'viewer deleted package';
 begin
 insert into public.client_saved_event_packages(client_id,created_by_contact_id,name) values('e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','EDDY QA denied');raise exception 'viewer saved package';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
update public.client_contacts set portal_role='organizer' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
set local role authenticated;
delete from public.client_saved_event_packages where id='f0001126-9510-4000-8000-000000000001';
do $$ begin assert not exists(select 1 from public.client_saved_event_packages where id='f0001126-9510-4000-8000-000000000001');end $$;
select set_config('request.jwt.claim.sub','f0001126-9999-4000-8000-000000000099',true);
select set_config('request.jwt.claims','{"sub":"f0001126-9999-4000-8000-000000000099","role":"authenticated"}',true);
do $$ begin
 assert not exists(select 1 from public.event_requests where id='f0001126-9520-4000-8000-000000000001');
 begin
 perform public.duplicate_client_event('f0001126-9500-4000-8000-000000000001','EDDY QA outsider','2030-06-15T13:00:00Z');raise exception 'outsider duplicated';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select jsonb_build_object('organizer_save_read_remove',true,'repeat_request',true,'duplicate_draft_and_new_codes',true,'no_players_host_attendees_feedback_copied',true,'past_date_rejected',true,'viewer_write_denied',true,'outsider_access_denied',true,'all_test_data_rolled_back',true) as checks;
