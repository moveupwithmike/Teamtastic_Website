begin;
set local role service_role;
do $$
declare p uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); q2 uuid:=gen_random_uuid(); tag text:=gen_random_uuid()::text; result jsonb;
begin
 insert into public.prospects(id,full_name,email,source,metadata)values(p,'QA proposal receipt','qa-proposal-'||tag||'@example.invalid','website','{"synthetic_test":true}');
 insert into public.deals(id,prospect_id,title,stage,expected_value)values(d,p,'QA proposal receipt','qualified',875);
 insert into public.proposals(id,deal_id,prospect_id,recipient_email,package_name,price,expires_on,deposit_url,subject,body_text,status,approved_at,approved_by)
 values(q,d,p,'qa-proposal-'||tag||'@example.invalid','QA',875,'2099-11-22','https://example.invalid/no-payment','QA proposal','QA proposal body','sending',now(),'QA');
 insert into public.tasks(prospect_id,title,source,fingerprint) values(p,'QA proposal recovery','proposal_reconciliation','proposal:reconcile:'||q),(p,'QA unrelated proposal task','proposal_reconciliation','proposal:reconcile:'||q2);
 result:=public.finalize_proposal_send(q,'qa-proposal-'||tag,'qa@example.invalid','QA proposal','QA proposal body',now(),'QA');
 if result->>'finalized' is distinct from 'true' then raise exception 'Proposal finalization failed: %',result;end if;
 if not exists(select 1 from public.tasks where fingerprint='proposal:reconcile:'||q and status='completed') or not exists(select 1 from public.tasks where fingerprint='proposal:reconcile:'||q2 and status<>'completed') then raise exception 'Proposal recovery task cleanup is incorrect';end if;
 result:=public.finalize_proposal_send(q,'qa-proposal-'||tag,'qa@example.invalid','QA proposal','QA proposal body',now(),'QA');
 if result->>'duplicate' is distinct from 'true' or (select count(*) from public.messages where provider_message_id='qa-proposal-'||tag)<>1 then raise exception 'Proposal replay duplicated history';end if;
 insert into public.proposals(id,deal_id,prospect_id,recipient_email,package_name,price,expires_on,deposit_url,subject,body_text,status,approved_at,approved_by)
 values(q2,d,p,'different-'||tag||'@example.invalid','QA',875,'2099-11-22','https://example.invalid/no-payment','QA proposal','QA proposal body','sending',now(),'QA');
 result:=public.finalize_proposal_send(q2,'qa-proposal-'||tag,'qa@example.invalid','QA proposal','QA proposal body',now(),'QA');
 if result->>'finalized' is distinct from 'false' then raise exception 'Proposal incorrectly accepted another recipient receipt';end if;
 result:=public.finalize_proposal_send(q2,'qa-changed-'||tag,'qa@example.invalid','Unapproved subject','QA proposal body',now(),'QA');
 if result->>'finalized' is distinct from 'false' then raise exception 'Proposal accepted unapproved content';end if;
 if not exists(select 1 from public.proposals where id=q2 and status='sending')then raise exception 'Rejected receipt changed proposal state';end if;
 if has_function_privilege('anon','public.finalize_proposal_send(uuid,text,text,text,text,timestamp with time zone,text)','execute') or has_function_privilege('authenticated','public.finalize_proposal_send(uuid,text,text,text,text,timestamp with time zone,text)','execute')then raise exception 'Browser can finalize proposals';end if;
end $$;
rollback;
select 'PASS: proposal receipt binding, replay and browser denial; all fixtures rolled back' as evidence;
