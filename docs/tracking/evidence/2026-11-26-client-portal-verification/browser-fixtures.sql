begin;
select set_config('teamtastic.orchestrator_write','on',true);
select set_config('teamtastic.orchestrator_submission','on',true);
do $$declare c uuid;begin
 select id into strict c from public.clients where id='f1920b44-52ca-49e5-aa1f-8e3b608065b1' and metadata->>'classification'='test_qa';
 insert into public.events(id,client_id,host_code,title,status,mode,event_type,scheduled_start_time,event_timezone,settings)
 values
 ('f0001126-0000-4000-8000-000000000001',c,'EDDY-QA-ONLY-1126-01','EDDY QA — Planning test','draft','individual','trivia','2026-12-17T19:00:00Z','America/New_York','{"synthetic_test":true,"qa_purpose":"client_portal_20261126"}'),
 ('f0001126-0000-4000-8000-000000000002',c,'EDDY-QA-ONLY-1126-02','EDDY QA — Known results','completed','individual','trivia','2026-11-25T19:00:00Z','America/New_York','{"orchestrator_v2":true,"synthetic_test":true,"qa_purpose":"client_portal_20261126"}'),
 ('f0001126-0000-4000-8000-000000000003',c,'EDDY-QA-ONLY-1126-03','EDDY QA — Genuine zero','completed','individual','trivia','2026-11-25T19:00:00Z','America/New_York','{"orchestrator_v2":true,"synthetic_test":true,"qa_purpose":"client_portal_20261126"}'),
 ('f0001126-0000-4000-8000-000000000004',c,'EDDY-QA-ONLY-1126-04','EDDY QA — Missing results','completed','individual','trivia','2026-11-25T19:00:00Z','America/New_York','{"orchestrator_v2":true,"synthetic_test":true,"qa_purpose":"client_portal_20261126"}');
end $$;
insert into public.round_states(event_id,phase,game_state) values
 ('f0001126-0000-4000-8000-000000000002','finished','{"lobby_open":true,"final_result":{"id":"f0001126-2000-4000-8000-000000000002","game_type":"trivia","standings":[{"rank":1,"id":"f0001126-1000-4000-8000-000000000001","name":"EDDY QA Winner","score":100},{"rank":2,"id":"f0001126-1000-4000-8000-000000000002","name":"EDDY QA Runner-up","score":0}],"badge_totals":{"rows":[{"lightning":1}]}}}'),
 ('f0001126-0000-4000-8000-000000000003','finished','{"lobby_open":true,"final_result":{"id":"f0001126-2000-4000-8000-000000000003","game_type":"trivia","standings":[{"rank":1,"id":"f0001126-1000-4000-8000-000000000003","name":"EDDY QA Zero","score":0}],"badge_totals":{"rows":[{"lightning":0}]}}}');
insert into public.players(id,event_id,name,score) values
 ('f0001126-1000-4000-8000-000000000001','f0001126-0000-4000-8000-000000000002','EDDY QA Winner',100),
 ('f0001126-1000-4000-8000-000000000002','f0001126-0000-4000-8000-000000000002','EDDY QA Runner-up',0),
 ('f0001126-1000-4000-8000-000000000003','f0001126-0000-4000-8000-000000000003','EDDY QA Zero',0);
insert into public.submissions(event_id,player_id,question_index,answer_type,is_correct,answer_value) values
 ('f0001126-0000-4000-8000-000000000002','f0001126-1000-4000-8000-000000000001',0,'standard',true,'QA private answer'),
 ('f0001126-0000-4000-8000-000000000003','f0001126-1000-4000-8000-000000000003',0,'standard',false,'QA private answer');
update public.submissions set points_awarded=100 where event_id='f0001126-0000-4000-8000-000000000002' and player_id='f0001126-1000-4000-8000-000000000001' and question_index=0;
-- Completion inserts can create future eligibility; keep no automatic work.
delete from public.rebooking_eligibilities where completed_event_id in ('f0001126-0000-4000-8000-000000000002','f0001126-0000-4000-8000-000000000003','f0001126-0000-4000-8000-000000000004');
set constraints all immediate;
do $$begin
 if exists(select 1 from public.email_queue where event_id in ('f0001126-0000-4000-8000-000000000001','f0001126-0000-4000-8000-000000000002','f0001126-0000-4000-8000-000000000003','f0001126-0000-4000-8000-000000000004')) then raise exception 'Unexpected test email queue; rollback';end if;
end $$;
commit;
select 'Created four isolated client-view fixtures; no event activated or email queued' result;
