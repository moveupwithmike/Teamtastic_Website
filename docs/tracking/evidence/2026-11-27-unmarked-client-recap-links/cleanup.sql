begin;
do $$ declare e uuid:='f0001127-7740-4000-8000-000000000001'; begin
 assert exists(select 1 from public.events where id=e and client_id='e774783d-1f4b-4205-a41a-2879faa63cfe' and settings->>'qa_purpose'='unmarked_client_recap_1127'),'QA ownership guard failed';
 assert not exists(select 1 from public.players where event_id=e),'Unexpected gameplay';
 assert not exists(select 1 from public.event_host_assignments where event_id=e),'Unexpected Host assignment';
 assert not exists(select 1 from public.email_queue where event_id=e),'Unexpected email';
 assert not exists(select 1 from public.event_communications where event_id=e),'Unexpected communication';
 assert not exists(select 1 from public.event_feedback where event_id=e),'Unexpected feedback write';
 assert not exists(select 1 from public.event_attendees where event_id=e),'Unexpected attendee write';
 delete from public.rebooking_eligibilities where completed_event_id=e;
 delete from public.events where id=e and client_id='e774783d-1f4b-4205-a41a-2879faa63cfe' and settings->>'qa_purpose'='unmarked_client_recap_1127';
end $$;
commit;
select 'PASS: only one labelled client display fixture and its eligibility removed' as cleanup;
