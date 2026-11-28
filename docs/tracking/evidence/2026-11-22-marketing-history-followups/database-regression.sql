-- Synthetic Website fixtures only. No provider calls or control changes; always rollback.
begin;
create temp table qa_marketing_control_hash as select md5(to_jsonb(c)::text) hash from public.system_config c where id=true;
alter table public.messages add constraint qa_marketing_save_fault check(provider_message_id not like 'qa-marketing-fault-%') not valid;
set local role service_role;
do $$
declare p uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); l uuid:=gen_random_uuid();
 tag text:=gen_random_uuid()::text; a uuid; b uuid; r jsonb; m jsonb; accepted timestamptz:=now()-interval '1 hour'; n integer;
begin
 if has_function_privilege('anon','public.finalize_marketing_email_attempt(uuid)','execute') or has_function_privilege('authenticated','public.begin_marketing_email_attempt(text,text,uuid,text,jsonb)','execute') then raise exception 'Browser access'; end if;
 insert into public.prospects(id,full_name,email,source,status,metadata) values(p,'Marketing history QA','qa-'||tag||'@example.invalid','website','new','{"synthetic_test":true}');
 insert into public.sequences(id,name) values(s,'qa-marketing-'||tag);
 insert into public.sequence_steps(sequence_id,step_number,delay_minutes,subject_template,body_template,status) values(s,2,60,'QA step 2','QA body','approved'),(s,3,180,'QA step 3','QA body','approved');
 insert into public.sequence_enrollments(id,sequence_id,prospect_id,status,current_step,next_action_at) values(e,s,p,'active',1,now()-interval '1 day');
 insert into public.outreach_drafts(id,prospect_id,subject,body_text,status,approved_at,approved_by,fingerprint,sequence_enrollment_id,sequence_step) values(d,p,'QA step 2','QA body','sending',now(),'qa','qa-'||tag,e,2);
 m:=jsonb_build_object('from','qa@example.invalid','to','qa-'||tag||'@example.invalid','subject','QA step 2','text','QA body');
 r:=public.begin_marketing_email_attempt('approved-outreach/'||d,'prospecting',d,null,m); a:=(r->>'attempt_id')::uuid;
 if r->>'allowed'<>'true' then raise exception 'Claim failed'; end if;
 r:=public.begin_marketing_email_attempt('approved-outreach/'||d,'prospecting',d,null,m); if r->>'allowed'<>'false' then raise exception 'Concurrent claim allowed'; end if;
 -- No reservation means no provider call: safe retry, with an atomic draft reset.
 perform public.settle_marketing_email_attempt(a,null,null,false,'prospecting_disabled');
 if(select status from public.outreach_drafts where id=d)<>'approved' then raise exception 'Blocked claim not reset'; end if;
 update public.outreach_drafts set status='sending' where id=d;
 r:=public.begin_marketing_email_attempt('approved-outreach/'||d,'prospecting',d,null,m); if r->>'allowed'<>'true' then raise exception 'Blocked retry denied'; end if;
 perform public.settle_marketing_email_attempt(a,'qa-marketing-fault-'||tag,accepted,true,null);
 begin
   perform public.finalize_marketing_email_attempt(a);
   raise exception 'Expected save fault';
 exception when check_violation then null; end;
 if(select status from public.marketing_email_attempts where id=a)<>'accepted' or (select current_step from public.sequence_enrollments where id=e)<>1 or exists(select 1 from public.messages where provider_message_id='qa-marketing-fault-'||tag) or (select status from public.outreach_drafts where id=d)<>'sending' then raise exception 'Partial write escaped rollback'; end if;
 -- Simulate provider-receipt save failure: pending claim blocks another delivery.
 insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,context,created_at) values(l,gen_random_uuid(),'Nurture history QA','qa-nurture-'||tag||'@example.invalid','qa-nurture-'||tag||'@example.invalid','event_quiz','{"synthetic_test":true}',now()-interval '2 days');
 m:=jsonb_build_object('from','qa@example.invalid','to','qa-nurture-'||tag||'@example.invalid','subject','QA nurture','html','<p>QA only</p>');
 r:=public.begin_marketing_email_attempt('nurture/'||l||'/nurture_day1','nurture',l,'nurture_day1',m); b:=(r->>'attempt_id')::uuid;
 perform public.settle_marketing_email_attempt(b,null,null,true,'timeout');
 r:=public.begin_marketing_email_attempt('nurture/'||l||'/nurture_day1','nurture',l,'nurture_day1',m); if r->>'allowed'<>'false' or r->>'status'<>'uncertain' then raise exception 'Uncertain attempt retried'; end if;
 perform public.settle_marketing_email_attempt(b,'qa-nurture-receipt-'||tag,accepted,true,null);
 perform public.finalize_marketing_email_attempt(b); perform public.finalize_marketing_email_attempt(b);
 if(select count(*) from public.messages where provider_message_id='qa-nurture-receipt-'||tag)<>1 or not exists(select 1 from public.notification_deliveries where lead_id=l and notification_type='nurture_day1' and status='sent' and attempts=1) then raise exception 'Nurture receipt/history replay failed'; end if;
end $$;
reset role;
alter table public.messages drop constraint qa_marketing_save_fault;
set local role service_role;
do $$
declare a public.marketing_email_attempts%rowtype; e uuid; accepted timestamptz; d uuid; r jsonb;
begin
 select * into a from public.marketing_email_attempts where provider_message_id like 'qa-marketing-fault-%';
 select sequence_enrollment_id into e from public.outreach_drafts where id=a.source_id;
 perform public.finalize_marketing_email_attempt(a.id); perform public.finalize_marketing_email_attempt(a.id);
 if(select count(*) from public.messages where provider_message_id=a.provider_message_id)<>1 then raise exception 'Duplicate history'; end if;
 if not exists(select 1 from public.sequence_enrollments where id=e and status='active' and current_step=2 and next_action_at=a.accepted_at+interval '180 minutes') then raise exception 'Followup not scheduled from acceptance'; end if;
 if exists(select 1 from public.tasks where fingerprint='marketing-email:'||a.id and status<>'completed') then raise exception 'Recovery task not closed'; end if;
 -- A reply arriving after acceptance must never be undone by history recovery.
 update public.sequence_enrollments set next_action_at=now()-interval '1 minute' where id=e;
 insert into public.outreach_drafts(prospect_id,subject,body_text,status,approved_at,approved_by,fingerprint,sequence_enrollment_id,sequence_step) values(a.prospect_id,'QA final','QA final','sending',now(),'qa','qa-final-'||a.id,e,3) returning id into d;
 r:=public.begin_marketing_email_attempt('approved-outreach/'||d,'prospecting',d,null,a.message||'{"subject":"QA final","text":"QA final"}');
 perform public.settle_marketing_email_attempt((r->>'attempt_id')::uuid,'qa-reply-race-'||a.id,now(),true,null);
 insert into public.messages(prospect_id,direction,message_type,from_address,status,classification,received_at) values(a.prospect_id,'inbound','inbound_reply',a.message->>'to','received','question',now());
 perform public.finalize_marketing_email_attempt((r->>'attempt_id')::uuid);
 if(select status from public.sequence_enrollments where id=e)<>'stopped_reply' then raise exception 'Reply stop restarted'; end if;
 -- Actual off gates remain in force throughout these history-only operations.
 r:=public.reserve_email_send('prospecting',a.message->>'to'); if r->>'allowed'='true' then raise exception 'Prospecting enabled'; end if;
 r:=public.reserve_email_send('nurture',a.message->>'to'); if r->>'allowed'='true' then raise exception 'Nurture enabled'; end if;
end $$;
do $$
declare tag text:=gen_random_uuid()::text; p uuid:=gen_random_uuid(); seq uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); d uuid; r jsonb; a uuid; mode text;
begin
 insert into public.prospects(id,full_name,email,source,status,metadata) values(p,'Marketing stop QA','qa-stop-'||tag||'@example.invalid','website','contacted','{"synthetic_test":true}');
 insert into public.sequences(id,name) values(seq,'qa-stop-'||tag);
 insert into public.sequence_steps(sequence_id,step_number,delay_minutes,subject_template,body_template,status) values(seq,3,60,'Final','Final','approved');
 insert into public.sequence_enrollments(id,sequence_id,prospect_id,status,current_step,next_action_at) values(e,seq,p,'active',2,now()-interval '1 day');
 foreach mode in array array['final','suppressed','missing'] loop
   update public.sequence_enrollments set status='active',current_step=2,next_action_at=now()-interval '1 day',stopped_reason=null where id=e;
   insert into public.outreach_drafts(prospect_id,subject,body_text,status,approved_at,approved_by,fingerprint,sequence_enrollment_id,sequence_step) values(p,'Final','Final','sending',now(),'qa','qa-'||mode||tag,e,3) returning id into d;
   r:=public.begin_marketing_email_attempt('approved-outreach/'||d,'prospecting',d,null,jsonb_build_object('from','qa@example.invalid','to','qa-stop-'||tag||'@example.invalid','subject','Final','text','Final')); a:=(r->>'attempt_id')::uuid;
   perform public.settle_marketing_email_attempt(a,'qa-'||mode||tag,now(),true,null);
   if mode='suppressed' then insert into public.suppression_list(email,reason,source) values('qa-stop-'||tag||'@example.invalid','unsubscribe','qa-marketing'); end if;
   if mode='missing' then
     delete from public.suppression_list where email_normalized='qa-stop-'||tag||'@example.invalid';
     insert into public.sequence_steps(sequence_id,step_number,delay_minutes,subject_template,body_template,status) values(seq,4,60,'Unapproved','Unapproved','draft');
   end if;
   perform public.finalize_marketing_email_attempt(a);
   if mode='final' and not exists(select 1 from public.sequence_enrollments where id=e and current_step=3 and status='completed' and next_action_at is null) then raise exception 'Last delivered follow-up did not complete'; end if;
   if mode='suppressed' and not exists(select 1 from public.sequence_enrollments where id=e and status='stopped_suppressed' and next_action_at is null) then raise exception 'Opt-out restarted'; end if;
   if mode='missing' and not exists(select 1 from public.sequence_enrollments where id=e and status='stopped_missing_step' and next_action_at is null) then raise exception 'Unapproved future step falsely completed'; end if;
 end loop;
end $$;
reset role;
do $$begin if(select hash from qa_marketing_control_hash) is distinct from(select md5(to_jsonb(c)::text) from public.system_config c where id=true)then raise exception 'Control state changed';end if;end$$;
rollback;
select 'PASS: marketing claim, safe blocked retry, uncertain hold, atomic save failure, history-only recovery, nurture receipt, replay, follow-up acceptance clock, reply and opt-out stops, final-step completion, missing-step hold, browser denial and off controls; all fixtures rolled back' as evidence;
