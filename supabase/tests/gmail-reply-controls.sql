begin;
set local role service_role;
do $$
declare l uuid:=gen_random_uuid(); p uuid; seq uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); draft uuid:=gen_random_uuid(); message uuid:=gen_random_uuid(); token text:=gen_random_uuid()::text; result jsonb;
begin
  insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,context) values(l,gen_random_uuid(),'Reply QA','reply-'||token||'@example.invalid','reply-'||token||'@example.invalid','event_quiz','{}');
  p:=public.sync_inbound_lead(l);
  insert into public.sequences(id,name) values(seq,'Reply QA '||token);
  insert into public.sequence_enrollments(id,sequence_id,prospect_id,status,next_action_at) values(e,seq,p,'active',now());
  insert into public.outreach_drafts(id,prospect_id,subject,body_text,status,approved_at,approved_by,fingerprint,sequence_enrollment_id) values(draft,p,'QA','QA','approved',now(),'qa','reply-qa:'||token,e);
  insert into public.tasks(prospect_id,title,source,fingerprint) values(p,'Conditional cold follow-up','manual','holiday:followup:'||token);
  insert into public.messages(id,prospect_id,direction,message_type,provider,provider_message_id,from_address,status,subject,classification,classification_confidence,received_at)
    values(message,p,'inbound','inbound_reply','gmail','reply-qa:'||token,'reply-'||token||'@example.invalid','received','Could you send pricing?','pricing_request',0.82,now());
  if (select status from public.sequence_enrollments where id=e)<>'stopped_reply' then raise exception 'Reply did not stop sequence'; end if;
  if exists(select 1 from public.tasks where fingerprint='holiday:followup:'||token and status<>'cancelled') then raise exception 'Conditional cold task survived reply'; end if;
  update public.system_config set prospecting_enabled=true where id=true;
  result:=public.reserve_email_send('prospecting','reply-'||token||'@example.invalid');
  if (result->>'allowed')::boolean or result->>'reason'<>'inbound_reply_received' then raise exception 'Normal reply did not block cold send: %',result; end if;
  if (select status from public.outreach_drafts where id=draft)<>'rejected' then raise exception 'Approved cold draft survived reply'; end if;
  if not exists(select 1 from jsonb_array_elements(public.get_daily_action_queue()) x where x->>'source'='inbound_reply' and x->>'prospect_id'=p::text) then raise exception 'Reply not visible in daily queue'; end if;
  insert into public.messages(prospect_id,direction,message_type,provider,provider_message_id,from_address,status,classification,classification_confidence,received_at)
    values(p,'inbound','inbound_reply','gmail','optout-qa:'||token,'reply-'||token||'@example.invalid','received','unsubscribe',0.99,now());
  if not exists(select 1 from public.suppression_list where email_normalized='reply-'||token||'@example.invalid') then raise exception 'Opt-out not durably suppressed'; end if;
  if not (select unsubscribed from public.leads where id=l) then raise exception 'Legacy nurture opt-out not stopped'; end if;
  update public.system_config set prospecting_enabled=true,nurture_enabled=true where id=true;
  result:=public.reserve_email_send('prospecting','reply-'||token||'@example.invalid');
  if (result->>'allowed')::boolean then raise exception 'Cold email allowed after reply'; end if;
  result:=public.reserve_email_send('nurture','reply-'||token||'@example.invalid');
  if (result->>'allowed')::boolean then raise exception 'Marketing nurture allowed after opt-out'; end if;
  insert into public.messages(prospect_id,direction,message_type,provider,provider_message_id,from_address,status,classification,classification_confidence,received_at)
    values(p,'inbound','inbound_reply','gmail','later-qa:'||token,'reply-'||token||'@example.invalid','received','interested',0.9,now());
  if (select status from public.prospects where id=p)<>'suppressed' then raise exception 'Later reply erased opt-out'; end if;
end
$$;
rollback;
