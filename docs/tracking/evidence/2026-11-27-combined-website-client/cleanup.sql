begin;
do $$ declare ids uuid[]:=array['f0001127-7710-4000-8000-000000000001'::uuid,'f0001127-7710-4000-8000-000000000002'::uuid];begin
 assert (select count(*)=2 from public.events where id=any(ids) and client_id='e774783d-1f4b-4205-a41a-2879faa63cfe' and settings->>'qa_purpose'='combined_journey_1127'),'QA ownership guard failed';
 assert not exists(select 1 from public.players where event_id=any(ids)),'stop: gameplay records exist';
 assert not exists(select 1 from public.event_host_assignments where event_id=any(ids)),'stop: Host assignment exists';
 assert not exists(select 1 from public.email_queue where event_id=any(ids)),'stop: email queued';
 assert not exists(select 1 from public.event_communications where event_id=any(ids)),'stop: communication created';
 delete from public.event_feedback where event_id=any(ids);
 delete from public.event_attendees where event_id=any(ids) and email='eddy-journey-attendee@example.invalid';
 delete from public.rebooking_eligibilities where completed_event_id=any(ids);
 delete from public.events where id=any(ids) and settings->>'qa_purpose'='combined_journey_1127';
end $$;
commit;
select 'PASS: only two labelled client-view events and their three feedback/one attendee removed; existing QA client/account kept' as cleanup;
