begin;
insert into public.events(id,client_id,host_code,code,title,status,mode,scheduled_start_time,event_timezone,settings)
values('f0001126-7000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','QA-COMMS-NO-HOST','EDDY-QA-COMMS','EDDY QA — Attendee communication check','scheduled','individual','2030-12-17T19:00:00Z','America/New_York','{"synthetic_test":true,"qa_purpose":"attendee_communication_rollback"}');
insert into public.event_attendees(id,event_id,client_id,name,email,created_by_contact_id)
values('f0001126-7100-4000-8000-000000000001','f0001126-7000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','EDDY QA Attendee','eddy-qa@example.invalid','612b8972-6e4f-4d15-8b71-459c91b9a389');
select set_config('request.jwt.claim.sub','d4bfd73d-7a6a-47d6-a450-0733844e5965',true);
select set_config('request.jwt.claims','{"sub":"d4bfd73d-7a6a-47d6-a450-0733844e5965","role":"authenticated"}',true);
set local role authenticated;
insert into public.event_communications(id,event_id,client_id,created_by_contact_id,communication_type,subject,message,recipients,scheduled_for,status)
values('f0001126-7200-4000-8000-000000000001','f0001126-7000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','invitation','[EDDY QA] Invitation','Rollback only',array['eddy-qa@example.invalid'],'2030-12-17T18:00:00Z','scheduled'),
('f0001126-7200-4000-8000-000000000002','f0001126-7000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','reminder','[EDDY QA] Reminder','Rollback only',array['eddy-qa@example.invalid'],'2030-12-16T19:00:00Z','scheduled');
do $$
declare n integer;
begin
 assert (select scheduled_for='2030-12-16T19:00:00Z'::timestamptz and communication_type='reminder' from public.event_communications where id='f0001126-7200-4000-8000-000000000002'),'saved reminder time/type';
 begin
  update public.event_communications set status='cancelled',subject='Must not rewrite sent content' where id='f0001126-7200-4000-8000-000000000001';
  raise exception 'cancellation changed contents';
 exception when insufficient_privilege then null; end;
 with changed as(update public.event_communications set status='cancelled' where id='f0001126-7200-4000-8000-000000000001' and status='scheduled' returning id) select count(*) into n from changed;
 assert n=1,'cancellation receipt must contain one row';
 with changed as(update public.event_communications set status='cancelled' where id='f0001126-7200-4000-8000-000000000001' and status='scheduled' returning id) select count(*) into n from changed;
 assert n=0,'duplicate cancellation must return no row';
 begin
  insert into public.event_communications(event_id,client_id,created_by_contact_id,communication_type,subject,recipients,scheduled_for,status)
  values('f0001126-7000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','invitation','Foreign recipient',array['stranger@example.invalid'],now()+interval '1 day','scheduled');
  raise exception 'foreign recipient accepted';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.event_communications(event_id,client_id,created_by_contact_id,communication_type,subject,recipients,status,provider_message_id)
  values('f0001126-7000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','invitation','Forged receipt',array['eddy-qa@example.invalid'],'sent','fake-provider');
  raise exception 'forged delivery receipt accepted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.event_communications set status='sending' where id='f0001126-7200-4000-8000-000000000002';
set local role authenticated;
do $$
declare n integer;
begin
 with changed as(update public.event_communications set status='cancelled' where id='f0001126-7200-4000-8000-000000000002' and status='scheduled' returning id) select count(*) into n from changed;
 assert n=0,'claimed reminder must not return a cancellation receipt';
 assert (select status='sending' from public.event_communications where id='f0001126-7200-4000-8000-000000000002');
end $$;
reset role;
update public.events set status='cancelled' where id='f0001126-7000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
 begin
  insert into public.event_communications(event_id,client_id,created_by_contact_id,communication_type,subject,recipients,scheduled_for,status)
  values('f0001126-7000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','reminder','Closed event',array['eddy-qa@example.invalid'],now()+interval '1 day','scheduled');
  raise exception 'closed event accepted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.events set status='scheduled' where id='f0001126-7000-4000-8000-000000000001';
update public.client_contacts set portal_role='viewer' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
set local role authenticated;
do $$ begin
 begin
  insert into public.event_communications(event_id,client_id,created_by_contact_id,communication_type,subject,recipients,scheduled_for,status)
  values('f0001126-7000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','612b8972-6e4f-4d15-8b71-459c91b9a389','reminder','Viewer write',array['eddy-qa@example.invalid'],now()+interval '1 day','scheduled');
  raise exception 'viewer scheduling accepted';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','f0001126-7999-4000-8000-000000000099',true);
select set_config('request.jwt.claims','{"sub":"f0001126-7999-4000-8000-000000000099","role":"authenticated"}',true);
do $$ begin
 assert (select count(*)=0 from public.event_communications where event_id='f0001126-7000-4000-8000-000000000001'),'foreign history must be hidden';
end $$;
reset role;
select jsonb_build_object('status','passed','invitation_schedule',true,'reminder_schedule_utc',true,'cancellation_receipt',true,'repeat_cancellation_zero_rows',true,'claimed_send_cancellation_zero_rows',true,'content_rewrite_rejected',true,'invalid_recipient_rejected',true,'forged_delivery_receipt_rejected',true,'closed_event_rejected',true,'viewer_rejected',true,'foreign_history_hidden',true,'rolled_back',true) as checks;
rollback;
