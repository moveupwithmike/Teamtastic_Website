begin;
do $qa$
declare c uuid:='e774783d-1f4b-4205-a41a-2879faa63cfe';cfg text;
begin
 select md5(to_jsonb(s)::text) into cfg from public.system_config s;
 assert exists(select 1 from public.clients where id=c and name='EDDY QA — Ordinary Client'),'QA client mismatch';
 assert exists(select 1 from public.client_contacts where id='612b8972-6e4f-4d15-8b71-459c91b9a389' and client_id=c and user_id='d4bfd73d-7a6a-47d6-a450-0733844e5965' and portal_role='organizer'),'QA membership mismatch';
 assert not exists(select 1 from public.events where id in('f0001129-7910-4000-8000-000000000001','f0001129-7910-4000-8000-000000000002')),'QA event collision';
 insert into public.events(id,client_id,host_code,title,status,mode,scheduled_start_time,event_timezone,attendee_count,settings) values
 ('f0001129-7910-4000-8000-000000000001',c,'QA-STEP4-DRAFT-1129','EDDY QA Step4 — Client planning','draft','individual','2030-12-17T22:00:00Z','America/Los_Angeles',24,'{"synthetic_test":true,"qa_purpose":"step4_acceptance_1129"}'),
 ('f0001129-7910-4000-8000-000000000002',c,'QA-STEP4-RECAP-1129','EDDY QA Step4 — Completed input, no game played','completed','individual','2026-11-28T22:00:00Z','America/Los_Angeles',0,'{"synthetic_test":true,"qa_purpose":"step4_acceptance_1129"}');
 insert into public.event_feedback(event_id,rating,would_recommend,answers) values('f0001129-7910-4000-8000-000000000002',5,true,'{"source":"step4_acceptance_1129"}'),('f0001129-7910-4000-8000-000000000002',3,false,'{"source":"step4_acceptance_1129"}');
 assert not exists(select 1 from public.players where event_id in('f0001129-7910-4000-8000-000000000001','f0001129-7910-4000-8000-000000000002')),'No player fixtures allowed';
 assert not exists(select 1 from public.event_host_assignments where event_id in('f0001129-7910-4000-8000-000000000001','f0001129-7910-4000-8000-000000000002')),'No host fixtures allowed';
 assert not exists(select 1 from public.email_queue where event_id in('f0001129-7910-4000-8000-000000000001','f0001129-7910-4000-8000-000000000002')),'No email queue allowed';
 assert cfg=(select md5(to_jsonb(s)::text) from public.system_config s),'Controls changed';
end $qa$;
commit;
select 'Two labelled client-view-only events and two feedback inputs; no financial/game/Host/email data created' as verified;
