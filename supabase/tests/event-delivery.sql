-- Uses real service-role contracts; rolls back all commercial/operations data.
begin;
set local request.jwt.claims='{"role":"service_role"}';
set local role service_role;
do $$
declare
  l uuid:=gen_random_uuid(); p uuid; d uuid:=gen_random_uuid(); pr uuid:=gen_random_uuid(); prop uuid:=gen_random_uuid();
  token text:=replace(gen_random_uuid()::text,'-',''); r jsonb; converted jsonb; payment_id uuid; refund_result jsonb; operator_id uuid; delivery jsonb; request_id uuid; game_id uuid; template_id uuid:=gen_random_uuid(); buyer_id uuid; buyer_email text; portal_contact uuid; snap jsonb; receipt jsonb; replay jsonb; setup_version bigint; player_id uuid; result_id text; cue text;
begin
  update public.system_config set phase4_lifecycle_enabled=true where id=true;
  insert into public.leads(id,submission_id,name,email,email_normalized,company,team_size,preferred_event_date,event_timezone,preferred_time,lead_source,audience_type,context)
  values(l,gen_random_uuid(),'Payment recovery QA','qa-'||token||'@example.invalid','qa-'||token||'@example.invalid','QA '||token,'25','2026-12-17','America/New_York','14:00','event_quiz','corporate','{"synthetic_test":true}');
  p:=public.sync_inbound_lead(l);
  insert into public.deals(id,prospect_id,title,stage,outcome,expected_value,currency,next_action,next_action_due_at,source)
  values(d,p,'QA hosted event','proposal_sent','open',875,'usd','Await approved payment',now(),'qa');
  insert into public.proposals(id,deal_id,prospect_id,recipient_email,package_name,price,expires_on,subject,body_text,deposit_url,status,approved_at,approved_by,sent_at,provider_message_id)
  values(prop,d,p,'qa-'||token||'@example.invalid','Hosted game show',875,current_date+7,'QA','QA','https://example.invalid/qa','sent',now(),'qa',now(),'qa-provider-'||token);
  insert into public.payment_requests(id,deal_id,proposal_id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
  values(pr,d,prop,'office_proposal','full_payment',87500,87500,'usd','qa','qa:'||token,'checkout_created',now()+interval '1 day','cs_qa_'||token);
  r:=public.reconcile_checkout_payment('evt_qa_'||token,'cs_qa_'||token,pr,'pi_qa_'||token,87500,'usd','paid',null,'different-payer-'||token||'@example.invalid','hosted_event_deposit',now(),true);
  payment_id:=(r->'payment'->>'id')::uuid;
  if r->>'eligible'<>'true' then raise exception 'Correct payment was rejected: %',r; end if;
  if (r->'payment'->>'lead_id')::uuid is distinct from l then raise exception 'Changed payer email orphaned deal'; end if;
  if (select status from public.payment_requests where id=pr)<>'paid' then raise exception 'Request not paid'; end if;
  if (select payment_kind from public.deal_payments where stripe_event_id=payment_id)<>'full_payment' then raise exception 'Full payment mislabeled'; end if;
  r:=public.reconcile_checkout_payment('evt_retry_'||token,'cs_qa_'||token,pr,'pi_qa_'||token,87500,'usd','unpaid',null,null,'hosted_event_deposit',now(),true);
  if r->'payment'->>'payment_status'<>'paid' or (select count(*) from public.deal_payments where stripe_event_id=payment_id)<>1 then raise exception 'Retry regressed/duplicated payment'; end if;
  -- A second, wrong-session payment cannot overwrite the settled contract.
  r:=public.reconcile_checkout_payment('evt_wrong_'||token,'cs_wrong_'||token,pr,'pi_wrong_'||token,100,'usd','paid',null,null,'hosted_event_deposit',now(),true);
  if r->>'eligible'<>'false' or (select status from public.payment_requests where id=pr)<>'paid' then raise exception 'Wrong-session payment corrupted settled request'; end if;
  if (select count(*) from public.deal_payments where deal_id=d)<>1 then raise exception 'Wrong-session payment entered ledger'; end if;
  converted:=public.process_paid_conversion(payment_id);
  if converted->>'converted'<>'true' or converted->>'event_request_id' is null then raise exception 'Operations handoff failed: %',converted; end if;
  if converted->>'event_id' is not null then raise exception 'Unconfirmed date created a delivery event'; end if;
  converted:=public.process_paid_conversion(payment_id);
  if converted->>'duplicate'<>'true' then raise exception 'Conversion retry duplicated handoff'; end if;
  if (select count(*) from public.commercial_handoffs where source_fingerprint='paid-conversion:'||payment_id)<>1 then raise exception 'Handoff count wrong'; end if;
  request_id:=(converted->>'event_request_id')::uuid;
  select id into operator_id from public.users where role='admin' and active order by id limit 1;
  if operator_id is null then raise exception 'No active operator for authenticated handoff rehearsal'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',operator_id)::text,true);
  insert into public.game_templates(id,name,game_type_id,version,content) values(template_id,'QA Delivery Trivia','trivia',1,'{"prompts":[{"text":"What is two plus two?","type":"multiple_choice","time_limit":30,"options":[{"text":"4","is_correct":true},{"text":"5"}]}]}');
  delivery:=public.create_hosted_event(jsonb_build_object('title','QA delivery draft','client_id',converted->>'client_id','event_type','trivia','mode','individual','settings',jsonb_build_object('max_players',25)), '[]',jsonb_build_array(jsonb_build_object('template_id',template_id,'title','QA Delivery Trivia','type','trivia','order',1,'content',jsonb_build_object('prompts',jsonb_build_array(jsonb_build_object('text','What is two plus two?','type','multiple_choice','options',jsonb_build_array(jsonb_build_object('text','4','is_correct',true),jsonb_build_object('text','5'))))))));
  perform public.finalize_event_request_conversion(request_id,(delivery->>'id')::uuid,null);
  if (select event_id from public.client_conversions where stripe_event_id=payment_id) is distinct from (delivery->>'id')::uuid then raise exception 'Paid conversion lost delivery link'; end if;
  if (select event_id from public.commercial_handoffs where source_fingerprint='paid-conversion:'||payment_id) is distinct from (delivery->>'id')::uuid then raise exception 'Handoff lost delivery link'; end if;
  if delivery->>'status'<>'draft' then raise exception 'Rehearsal published an event'; end if;

  game_id:=(delivery->>'id')::uuid;
  if not exists(select 1 from public.client_contacts where client_id=(converted->>'client_id')::uuid and email='qa-'||token||'@example.invalid') then raise exception 'Paid handoff missing portal contact'; end if;
  execute 'reset role';
  select u.id,a.email into buyer_id,buyer_email from public.users u join auth.users a on a.id=u.id where u.role='player' and u.active and a.email_confirmed_at is not null order by u.id limit 1;
  if buyer_id is null then raise exception 'No existing verified buyer identity for rollback-only claim test'; end if;
  execute 'set local role service_role';
  update public.client_contacts set email=buyer_email where client_id=(converted->>'client_id')::uuid returning id into portal_contact;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer_id)::text,true);
  select to_jsonb(c) into receipt from public.claim_client_portal_contact() c;
  if receipt->>'outcome'<>'claimed' then raise exception 'Portal claim failed: %',receipt; end if;
  execute 'set local role authenticated';
  if not exists(select 1 from public.events where id=game_id) then raise exception 'Client cannot read own delivery event'; end if;
  execute 'reset role';execute 'set local role service_role';
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',operator_id)::text,true);
  update public.events set scheduled_start_time=now()+interval '4 years',event_timezone='America/New_York',contact_email='qa-'||token||'@example.invalid' where id=game_id;
  receipt:=public.publish_event(game_id,1,'qa-publish:'||token,'Rollback-only delivery rehearsal');
  if receipt->>'status' is distinct from 'succeeded' then raise exception 'Event publish failed: %',receipt; end if;
  execute 'set local role authenticated';
  snap:=public.get_host_setup(game_id);
  receipt:=public.command_setup(game_id,'refresh_content','{}',(snap->>'state_version')::bigint,gen_random_uuid());
  if receipt->>'accepted' is distinct from 'true' then raise exception 'Content preparation failed: %',receipt; end if;
  snap:=public.get_host_setup(game_id);
  receipt:=public.command_setup(game_id,'open_lobby','{}',(snap->>'state_version')::bigint,gen_random_uuid());
  if receipt->>'accepted' is distinct from 'true' then raise exception 'Lobby opening failed: %',receipt; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer_id)::text,true);
  receipt:=public.join_event_as_player(game_id,'Delivery QA player');
  select id into player_id from public.players where public.players.event_id=game_id and user_id=buyer_id;
  snap:=public.get_event_bootstrap_state(game_id);
  if snap->>'can_manage'='true' then raise exception 'Player got Host authority'; end if;
  receipt:=public.game_command(game_id,'start_game','{}',(snap->>'state_version')::bigint,'qa-player-deny:'||token);
  if receipt->>'code' is distinct from '42501' then raise exception 'Player launch not denied: %',receipt; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',operator_id)::text,true);
  snap:=public.get_host_setup(game_id);
  receipt:=public.command_setup(game_id,'start_game','{}',(snap->>'state_version')::bigint,gen_random_uuid());
  if receipt->>'accepted' is distinct from 'true' then raise exception 'Game launch failed: %',receipt; end if;
  -- Simulate the server countdown having elapsed within the rollback-only test.
  -- No client is granted a timer/state writer by this fixture operation.
  execute 'reset role'; execute 'set local role service_role';
  perform set_config('teamtastic.orchestrator_write','on',true);
  update public.round_states set game_state=jsonb_set(game_state,'{lobby_intro_at}',to_jsonb(statement_timestamp()-interval '1 second')) where event_id=game_id;
  perform set_config('teamtastic.orchestrator_write','',true);
  execute 'set local role authenticated';
  snap:=public.get_event_bootstrap_state(game_id);
  receipt:=public.game_command(game_id,'start_question','{"duration_seconds":30}',(snap->>'state_version')::bigint,'qa-question:'||token);
  if receipt->>'accepted' is distinct from 'true' then raise exception 'Question start failed: %',receipt; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer_id)::text,true);
  snap:=public.get_event_bootstrap_state(game_id);
  if snap#>>'{current_question,correct_answers}' is not null then raise exception 'Answer key leaked to player'; end if;
  receipt:=public.submit_answer(p_event_id=>game_id,p_player_id=>player_id,p_question_index=>(snap#>>'{round_state,current_question_index}')::integer,p_answer_value=>'4',p_server_grade=>true,p_round_type=>'trivia',p_question_id=>(snap#>>'{current_question,id}')::uuid,p_round_id=>(snap#>>'{current_round,id}')::uuid,p_question_sub_index=>coalesce((snap#>>'{player,submission_epoch}')::integer,0));
  if not exists(select 1 from public.players where id=player_id and score>0) then raise exception 'Correct answer not scored: %',receipt; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',operator_id)::text,true);
  snap:=public.get_event_bootstrap_state(game_id);
  receipt:=public.game_command(game_id,'reveal_answer','{}',(snap->>'state_version')::bigint,'qa-reveal:'||token);
  if receipt->>'accepted' is distinct from 'true' then raise exception 'Answer reveal failed: %',receipt; end if;
  snap:=public.get_event_bootstrap_state(game_id);
  receipt:=public.game_command(game_id,'finish','{"confirm_skip_remaining":true}',(snap->>'state_version')::bigint,'qa-finish:'||token);
  if receipt->>'accepted' is distinct from 'true' then raise exception 'Game finish failed: %',receipt; end if;
  snap:=public.get_event_bootstrap_state(game_id); result_id:=snap#>>'{final_result,id}';
  if result_id is null then raise exception 'Missing frozen results'; end if;
  for i in 1..6 loop
    snap:=public.get_event_bootstrap_state(game_id);
    cue:=case when not coalesce((snap#>>'{podium,ranking_complete}')::boolean,false) then 'reveal_podium_place'
      when not coalesce((snap#>>'{podium,awards_revealed}')::boolean,false) then 'reveal_mvp_awards' else 'show_group_photo' end;
    receipt:=public.game_command(game_id,cue,'{}',(snap->>'state_version')::bigint,'qa-closing:'||token||':'||i);
    if receipt->>'accepted' is distinct from 'true' then raise exception 'Closing cue % failed: %',cue,receipt; end if;
    exit when cue='show_group_photo';
  end loop;
  snap:=public.get_event_bootstrap_state(game_id);
  receipt:=public.game_command(game_id,'share_feedback' ,'{}',(snap->>'state_version')::bigint,'qa-feedback:'||token);
  if receipt->>'accepted' is distinct from 'true' then raise exception 'Feedback handoff failed: %',receipt; end if;
  receipt:=public.complete_event(game_id,(select lifecycle_version from public.events where id=game_id),'qa-complete:'||token,'Rollback-only event closeout');
  if receipt->>'status' is distinct from 'succeeded' then raise exception 'Event completion failed: %',receipt; end if;
  replay:=public.complete_event(game_id,(receipt->>'lifecycle_version')::bigint,'qa-repeat-complete:'||token,'Rollback-only event closeout');
  if replay->>'status'='succeeded' then raise exception 'Event completed twice'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer_id)::text,true);
  if not exists(select 1 from public.events where id=game_id and status='completed') then raise exception 'Client portal missing completed event'; end if;
  if public.get_event_bootstrap_state(game_id)#>>'{final_result,id}' is distinct from result_id then raise exception 'Player lost frozen results after completion'; end if;
end $$;
rollback;
select 'PASS: paid handoff, portal claim/RLS, publish, authored content, admission, player authorization, hosted launch, server grading, frozen results, feedback, canonical completion; all fixtures rolled back' as evidence;
