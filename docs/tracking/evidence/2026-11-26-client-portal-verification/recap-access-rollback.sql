-- Story 7.27: disposable fixtures, no email jobs or external side effects survive rollback.
begin;
select set_config('teamtastic.orchestrator_write','on',true);
select set_config('teamtastic.orchestrator_submission','on',true);
insert into auth.users(id,aud,role,email,created_at,updated_at) values
 ('00000000-0000-0000-0000-000000007271','authenticated','authenticated','recap-contact@example.invalid',now(),now()),
 ('00000000-0000-0000-0000-000000007272','authenticated','authenticated','recap-outsider@example.invalid',now(),now());
update public.users set role='client' where id='00000000-0000-0000-0000-000000007271';
insert into public.clients(id,name) values ('00000000-0000-0000-0000-000000007273','Recap fixture');
insert into public.client_contacts(client_id,user_id,name,email) values
 ('00000000-0000-0000-0000-000000007273','00000000-0000-0000-0000-000000007271','Recap Contact','recap-contact@example.invalid');
insert into public.events(id,client_id,host_code,title,status,mode,event_type,settings) values
 ('00000000-0000-0000-0000-000000007274','00000000-0000-0000-0000-000000007273','recap-fixture','Recap fixture','completed','individual','trivia','{"orchestrator_v2":true}'),
 ('00000000-0000-0000-0000-000000007275','00000000-0000-0000-0000-000000007273','recap-missing','Missing evidence','completed','individual','trivia','{"orchestrator_v2":true}');
insert into public.round_states(event_id,phase,game_state) values
 ('00000000-0000-0000-0000-000000007274','finished','{"lobby_open":true,"final_result":{"id":"00000000-0000-0000-0000-000000007278","game_type":"trivia","standings":[{"rank":1,"id":"p","name":"Frozen winner","score":250}],"badge_totals":{"rows":[{"id":"p","name":"Frozen winner","lightning":1,"round_mvp":2}]}}}');
insert into public.players(id,event_id,name,score) values
 ('00000000-0000-0000-0000-000000007276','00000000-0000-0000-0000-000000007274','Mutable score',999),
 ('00000000-0000-0000-0000-000000007277','00000000-0000-0000-0000-000000007274','Other player',0);
insert into public.submissions(event_id,player_id,question_index,answer_type,is_correct,answer_value) values
 ('00000000-0000-0000-0000-000000007274','00000000-0000-0000-0000-000000007276',0,'standard',true,'private answer'),
 ('00000000-0000-0000-0000-000000007274','00000000-0000-0000-0000-000000007276',1,'standard',false,'private answer');
select set_config('teamtastic.orchestrator_write','',true);
select set_config('teamtastic.orchestrator_submission','',true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000007271","role":"authenticated"}',true);
do $$ declare r jsonb; begin
 r:=public.get_client_event_recap('00000000-0000-0000-0000-000000007274');
 assert r->>'participant_count'='2', 'participant count';
 assert r->>'participation_percentage'='50', 'response participation';
 assert r->>'accuracy_percentage'='50', 'graded accuracy';
 assert r->>'badge_count'='3', 'frozen badge totals';
 assert r#>>'{standings,0,score}'='250', 'frozen score instead of mutable 999';
 assert r::text not like '%private answer%', 'no raw answers';
 assert not(r ? 'game_state'), 'no private game state';
 begin
   assert (select count(*) from public.submissions where event_id='00000000-0000-0000-0000-000000007274')=0, 'client raw submissions are hidden';
 exception when insufficient_privilege then null; end;
 begin
   assert (select count(*) from public.round_states where event_id='00000000-0000-0000-0000-000000007274')=0, 'client raw round state is hidden';
 exception when insufficient_privilege then null; end;
 r:=public.get_client_event_recap('00000000-0000-0000-0000-000000007275');
 assert r->>'accuracy_percentage' is null and r->>'participation_percentage' is null and r->>'badge_count' is null and r->>'standings' is null, 'missing evidence is unknown';
 assert r->>'participant_count'='0', 'authorized empty population is real zero';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000007272","role":"authenticated"}',true);
do $$ begin
 begin
 perform public.get_client_event_recap('00000000-0000-0000-0000-000000007274');
 raise exception 'Outsider was allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 assert not has_function_privilege('anon','public.get_client_event_recap(uuid)','execute'), 'anonymous execution denied';
 assert has_function_privilege('authenticated','public.get_client_event_recap(uuid)','execute'), 'authenticated API is available';
end $$;
select 'Client recap authorization and aggregate assertions passed' as result;
rollback;

