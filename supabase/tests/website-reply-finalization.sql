-- Synthetic Website reply receipts only. All fixtures and queued work roll back.
begin;
-- Force a late audit-write failure to prove that message/status writes are atomic.
alter table public.sales_response_revisions add constraint qa_reply_atomicity_guard
  check (subject is distinct from 'QA rollback guard') not valid;
set local role service_role;
do $$
declare
  l uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); r3 uuid:=gen_random_uuid();
  tag text:=gen_random_uuid()::text; result jsonb; sig text:='public.finalize_sales_response_send(uuid,text,text,text,text,timestamp with time zone,text)';
begin
 if exists(select 1 from public.system_config where id=true and(outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled or phase4_email_enabled or social_master_enabled or advertising_master_enabled)) then raise exception 'Outbound must remain off';end if;
 -- Reproduce the prior runtime/schema mismatch without persisting anything.
 begin execute 'insert into public.messages(metadata) values(''{}''::jsonb)';raise exception 'Expected obsolete metadata write to fail';exception when undefined_column then null;end;
 insert into public.prospects(id,full_name,email,source,metadata)values(p,'QA reply rollback','qa-reply-'||tag||'@example.invalid','website','{"synthetic_test":true}');
 insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,prospect_id,context)
 values(l,gen_random_uuid(),'QA reply rollback','qa-reply-'||tag||'@example.invalid','qa-reply-'||tag||'@example.invalid','website',p,'{"synthetic_test":true}');
 insert into public.sales_response_drafts(id,lead_id,prospect_id,response_type,recipient_email,recommended_package,subject,generated_body,body_text,status,generated_by)
 values(r,l,p,'availability','qa-reply-'||tag||'@example.invalid','QA','QA reply','QA body','QA body','sending','QA');
 insert into public.tasks(prospect_id,title,source,fingerprint) values(p,'QA reply recovery','sales_response_reconciliation','sales-response:reconcile:'||r);
 result:=public.finalize_sales_response_send(r,'qa-provider-'||tag,'qa@example.invalid','QA reply','QA body',now(),'QA');
 if result->>'finalized' is distinct from 'true' then raise exception 'Finalization failed: %',result;end if;
 if not exists(select 1 from public.sales_response_drafts where id=r and status='sent' and provider_message_id='qa-provider-'||tag) then raise exception 'Sent state missing';end if;
 if (select count(*) from public.messages where provider='resend' and provider_message_id='qa-provider-'||tag)<>1 then raise exception 'Message history missing';end if;
 if not exists(select 1 from public.tasks where fingerprint='sales-response:reconcile:'||r and status='completed')then raise exception 'Recovery task did not close';end if;
 result:=public.finalize_sales_response_send(r,'qa-provider-'||tag,'qa@example.invalid','QA reply','QA body',now(),'QA');
 if result->>'duplicate' is distinct from 'true' or (select count(*) from public.sales_response_revisions where response_id=r and revision_type='sent')<>1 then raise exception 'Replay duplicated history';end if;
 result:=public.finalize_sales_response_send(r,'qa-provider-'||tag,'qa@example.invalid','Changed subject','QA body',now(),'QA');
 if result->>'finalized' is distinct from 'false' then raise exception 'Changed content accepted';end if;
 insert into public.sales_response_drafts(id,lead_id,prospect_id,response_type,recipient_email,recommended_package,subject,generated_body,body_text,status,generated_by)
 values(r2,l,p,'availability','different-'||tag||'@example.invalid','QA','QA reply','QA body','QA body','reconcile_required','QA');
 result:=public.finalize_sales_response_send(r2,'qa-provider-'||tag,'qa@example.invalid','QA reply','QA body',now(),'QA');
 if result->>'reason' is distinct from 'provider_message_conflict' then raise exception 'Another recipient reused the provider receipt';end if;
 insert into public.sales_response_drafts(id,lead_id,prospect_id,response_type,recipient_email,recommended_package,subject,generated_body,body_text,status,generated_by)
 values(r3,l,p,'availability','qa-reply-'||tag||'@example.invalid','QA','QA rollback guard','QA body','QA body','sending','QA');
 begin
  perform public.finalize_sales_response_send(r3,'qa-rollback-'||tag,'qa@example.invalid','QA rollback guard','QA body',now(),'QA');
  raise exception 'Expected audit insert to fail';
 exception when check_violation then null;end;
 if exists(select 1 from public.messages where provider_message_id='qa-rollback-'||tag) or not exists(select 1 from public.sales_response_drafts where id=r3 and status='sending') then raise exception 'Late failure left partial history';end if;
 if has_function_privilege('anon',sig,'execute') or has_function_privilege('authenticated',sig,'execute') then raise exception 'Browser can finalize replies';end if;
 if exists(select 1 from public.system_config where id=true and(outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled or phase4_email_enabled or social_master_enabled or advertising_master_enabled)) then raise exception 'Test changed outbound switches';end if;
end $$;
rollback;
select 'PASS: prior schema mismatch reproduced; atomic reply history, replay, content binding, receipt conflict, rollback and browser denial checked; all fixtures rolled back' as evidence;
