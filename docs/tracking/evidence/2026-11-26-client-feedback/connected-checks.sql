-- Isolated client feedback only. No gameplay, Player or Host commands. Roll back all fixtures.
begin;
insert into public.events(id,client_id,host_code,title,status,mode,scheduled_start_time,event_timezone,settings)
values
('f0001126-9000-4000-8000-000000000001','e774783d-1f4b-4205-a41a-2879faa63cfe','QA-FEEDBACK-UNUSED-1','EDDY QA — Feedback averages','completed','individual','2026-11-25T19:00:00Z','America/New_York','{"synthetic_test":true,"qa_purpose":"client_feedback_rollback"}'),
('f0001126-9000-4000-8000-000000000002','e774783d-1f4b-4205-a41a-2879faa63cfe','QA-FEEDBACK-UNUSED-2','EDDY QA — Empty feedback','completed','individual','2026-11-25T19:00:00Z','America/New_York','{"synthetic_test":true,"qa_purpose":"client_feedback_rollback"}'),
('f0001126-9000-4000-8000-000000000003','e774783d-1f4b-4205-a41a-2879faa63cfe','QA-FEEDBACK-UNUSED-3','EDDY QA — Missing legacy metrics','completed','individual','2026-11-25T19:00:00Z','America/New_York','{"synthetic_test":true,"qa_purpose":"client_feedback_rollback"}'),
('f0001126-9000-4000-8000-000000000004','f1920b44-52ca-49e5-aa1f-8e3b608065b1','QA-FEEDBACK-UNUSED-4','EDDY QA — Foreign client feedback','completed','individual','2026-11-25T19:00:00Z','America/New_York','{"synthetic_test":true,"qa_purpose":"client_feedback_rollback"}');
insert into public.event_feedback(event_id,rating,would_recommend,answers) values
('f0001126-9000-4000-8000-000000000001',5,true,'{"favorite":"Team moments","difficulty":"Just right","word":"Fun"}'),
('f0001126-9000-4000-8000-000000000001',3,false,'{"favorite":"The questions","difficulty":"A bit tough","word":" fun "}');
insert into public.event_feedback(event_id,rating,would_recommend,answers)
select 'f0001126-9000-4000-8000-000000000003',null,null,'{}' from generate_series(1,3);
select set_config('request.jwt.claim.sub','d4bfd73d-7a6a-47d6-a450-0733844e5965',true);
select set_config('request.jwt.claims','{"sub":"d4bfd73d-7a6a-47d6-a450-0733844e5965","role":"authenticated"}',true);
set local role authenticated;
do $$
declare first_receipt jsonb; replay jsonb; s record;
begin
 assert (select count(*)=0 from public.get_client_event_feedback_summaries(array['f0001126-9000-4000-8000-000000000001'::uuid])),'two responses must remain private';
 assert (select count(*)=0 from public.get_client_event_feedback_summaries(array['f0001126-9000-4000-8000-000000000002'::uuid])),'empty event must not invent metrics';
 first_receipt:=public.submit_event_feedback('f0001126-9000-4000-8000-000000000001',null,4,null,'{"word":"CONFIDENTIAL","source":"client_qa"}');
 replay:=public.submit_event_feedback('f0001126-9000-4000-8000-000000000001',null,5,true,'{"word":"Must not overwrite"}');
 assert first_receipt=replay and first_receipt->>'status'='succeeded','repeat submission must return same receipt';
 select * into s from public.get_client_event_feedback_summaries(array['f0001126-9000-4000-8000-000000000001'::uuid]);
 assert s.response_count=3 and s.average_rating=4.0,'mean rating must be (5+3+4)/3';
 assert s.recommend_percentage=50,'unknown recommendation excluded from denominator';
 assert s.repeated_words='{"fun":2}'::jsonb,'single free-text response must stay private';
 assert s.favorite_breakdown='{"Team moments":1,"The questions":1}'::jsonb;
 select * into s from public.get_client_event_feedback_summaries(array['f0001126-9000-4000-8000-000000000003'::uuid]);
 assert s.response_count=3 and s.average_rating is null and s.recommend_percentage is null,'missing legacy metrics must remain null';
 assert (select count(*)=0 from public.event_feedback where event_id='f0001126-9000-4000-8000-000000000001'),'client must not read individual feedback';
 begin
  insert into public.event_feedback(event_id,rating) values('f0001126-9000-4000-8000-000000000001',5);
  raise exception 'raw insert allowed';
 exception when insufficient_privilege then null; end;
 begin
  perform public.submit_event_feedback('f0001126-9000-4000-8000-000000000001',null,6,null,'{}');
  raise exception 'invalid rating allowed';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.submit_event_feedback('f0001126-9000-4000-8000-000000000001',null,null,null,'{}');
  raise exception 'missing rating allowed';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.submit_event_feedback('f0001126-9000-4000-8000-000000000001',null,4,null,'[]');
  raise exception 'invalid answer object allowed';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.submit_event_feedback('f0001126-9000-4000-8000-000000000004',null,4,null,'{}');
  raise exception 'foreign submission allowed';
 exception when insufficient_privilege then null; end;
 begin
  perform public.get_client_event_feedback_summaries(array['f0001126-9000-4000-8000-000000000001'::uuid,'f0001126-9000-4000-8000-000000000004'::uuid]);
  raise exception 'foreign mixed aggregate allowed';
 exception when others then
  if sqlerrm<>'Not authorized to view feedback for one or more events' then raise;end if;
 end;
end $$;
reset role;
update public.event_feedback set would_recommend=false where event_id='f0001126-9000-4000-8000-000000000003';
update public.client_contacts set portal_role='viewer' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
set local role authenticated;
do $$ declare s record;begin
 select * into s from public.get_client_event_feedback_summaries(array['f0001126-9000-4000-8000-000000000003'::uuid]);
 assert s.recommend_percentage=0 and s.average_rating is null,'genuine zero recommendation must remain zero';
end $$;
select set_config('request.jwt.claim.sub','f0001126-9999-4000-8000-000000000099',true);
select set_config('request.jwt.claims','{"sub":"f0001126-9999-4000-8000-000000000099","role":"authenticated"}',true);
do $$ begin
 begin perform public.submit_event_feedback('f0001126-9000-4000-8000-000000000001',null,5,true,'{}');raise exception 'outsider submission allowed';exception when insufficient_privilege then null;end;
 begin perform public.get_client_event_feedback_summaries(array['f0001126-9000-4000-8000-000000000001'::uuid]);raise exception 'outsider aggregate allowed';exception when others then if sqlerrm<>'Not authorized to view feedback for one or more events' then raise;end if;end;
end $$;
reset role;
select jsonb_build_object('status','passed','submission_and_replay',true,'minimum_three_responses',true,'average_rating',4.0,'recommendation_percentage',50,'unknown_answer_excluded',true,'genuine_zero_preserved',true,'missing_metrics_null',true,'individual_feedback_hidden',true,'single_words_hidden',true,'invalid_submissions_rejected',true,'foreign_access_denied',true,'viewer_can_read_aggregate',true,'rollback_only',true) as checks;
rollback;
