begin;
do $$ declare c uuid:='e774783d-1f4b-4205-a41a-2879faa63cfe';begin
 assert exists(select 1 from public.clients where id=c and name='EDDY QA — Ordinary Client'),'QA client identity changed';
 assert not exists(select 1 from public.events where id in('f0001127-7710-4000-8000-000000000001','f0001127-7710-4000-8000-000000000002')),'QA fixture exists';
 insert into public.events(id,client_id,host_code,title,status,mode,scheduled_start_time,event_timezone,attendee_count,settings) values
 ('f0001127-7710-4000-8000-000000000001',c,'QA-JOURNEY-DRAFT-1127','EDDY QA — Combined journey planning','draft','individual','2030-12-17T22:00:00Z','America/Los_Angeles',24,'{"synthetic_test":true,"qa_purpose":"combined_journey_1127"}'),
 ('f0001127-7710-4000-8000-000000000002',c,'QA-JOURNEY-RECAP-1127','EDDY QA — Completed input, no game played','completed','individual','2026-11-25T22:00:00Z','America/Los_Angeles',0,'{"synthetic_test":true,"qa_purpose":"combined_journey_1127"}');
 insert into public.event_feedback(event_id,rating,would_recommend,answers) values
 ('f0001127-7710-4000-8000-000000000002',5,true,'{"source":"combined_journey_1127"}'),
 ('f0001127-7710-4000-8000-000000000002',3,false,'{"source":"combined_journey_1127"}');
 assert not exists(select 1 from public.players where event_id in('f0001127-7710-4000-8000-000000000001','f0001127-7710-4000-8000-000000000002')),'player rows appeared';
 assert not exists(select 1 from public.email_queue where event_id in('f0001127-7710-4000-8000-000000000001','f0001127-7710-4000-8000-000000000002')),'email queue appeared';
 assert not exists(select 1 from public.event_host_assignments where event_id in('f0001127-7710-4000-8000-000000000001','f0001127-7710-4000-8000-000000000002')),'host assignment appeared';
end $$;
commit;
select 'PASS: two labelled client-view fixtures, no payment, email, player or Host work' as evidence;