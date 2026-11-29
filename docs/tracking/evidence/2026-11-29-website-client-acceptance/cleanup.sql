begin;
do $qa$ declare ids uuid[]:=array['f0001129-7910-4000-8000-000000000001'::uuid,'f0001129-7910-4000-8000-000000000002'::uuid]; begin
 assert (select count(*)=2 from events where id=any(ids) and client_id='e774783d-1f4b-4205-a41a-2879faa63cfe' and settings->>'qa_purpose'='step4_acceptance_1129'),'QA ownership mismatch';
 assert not exists(select 1 from players where event_id=any(ids)),'gameplay exists';
 assert not exists(select 1 from event_host_assignments where event_id=any(ids)),'Host assignment exists';
 assert not exists(select 1 from email_queue where event_id=any(ids)),'email queued';
 assert not exists(select 1 from event_communications where event_id=any(ids)),'communication exists';
 assert (select count(*)=1 from event_attendees where event_id=any(ids) and email='eddy-step4@example.invalid'),'attendee mismatch';
 assert (select count(*)=3 from event_feedback where event_id=any(ids)),'feedback mismatch';
 assert exists(select 1 from event_requests where id='67d7889d-d536-49c3-9e7c-d9be778b640f' and client_id='e774783d-1f4b-4205-a41a-2879faa63cfe' and title='EDDY QA Step4 — Repeat planning request' and contact_email='eddy-step4@example.invalid' and status='pending' and converted_event_id is null),'request mismatch';
 delete from event_feedback where event_id=any(ids);
 delete from event_attendees where event_id=any(ids) and email='eddy-step4@example.invalid';
 delete from rebooking_eligibilities where completed_event_id=any(ids);
 delete from events where id=any(ids) and settings->>'qa_purpose'='step4_acceptance_1129';
 delete from event_requests where id='67d7889d-d536-49c3-9e7c-d9be778b640f' and title='EDDY QA Step4 — Repeat planning request';
end $qa$;
commit;
select (select count(*) from events where id in('f0001129-7910-4000-8000-000000000001','f0001129-7910-4000-8000-000000000002')) as remaining_qa_events,(select count(*) from event_requests where id='67d7889d-d536-49c3-9e7c-d9be778b640f') as remaining_qa_requests,(select count(*) from auth.sessions where user_id='d4bfd73d-7a6a-47d6-a450-0733844e5965') as qa_sessions,(select md5(to_jsonb(c)::text) from system_config c) as config_hash;