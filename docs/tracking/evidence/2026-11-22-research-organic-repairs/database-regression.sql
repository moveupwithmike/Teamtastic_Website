begin;
create temp table qa_research_controls as select md5(to_jsonb(c)::text) hash from public.system_config c where id=true;
alter table public.organic_opportunities add constraint qa_organic_draft_failure check(not(fingerprint like 'qa-research-fault-%' and status='drafted')) not valid;
set local role service_role;
do $$
declare sid uuid; o uuid:=gen_random_uuid(); token uuid:=gen_random_uuid(); r jsonb; tag text:=gen_random_uuid()::text; link text; d uuid;
begin
 if exists(select 1 from public.signal_sources where provider='gdelt' and enabled) or not exists(select 1 from public.signal_sources where provider='gdelt') then raise exception 'News source missing or enabled'; end if;
 if(select count(*) from public.organic_sources where source_key in ('manual','reddit-approved-api','existing-signals') and not enabled)<>3 then raise exception 'Restored organic source setup wrong'; end if;
 if has_function_privilege('anon','public.save_organic_review_draft(uuid,text,text)','execute') or has_function_privilege('authenticated','public.save_organic_review_draft(uuid,text,text)','execute') or has_function_privilege('anon','public.organic_drafts_needing_recovery(uuid,integer,integer)','execute') then raise exception 'Browser access'; end if;
 select id into sid from public.organic_sources where source_key='reddit-approved-api';
 insert into public.organic_opportunities(id,source_id,source_url,excerpt,status,intent_score,recommended_page,tracking_token,fingerprint,raw_data)
 values(o,sid,'https://example.invalid/qa','QA only','scored',90,'/virtual-holiday-party',token,'qa-research-fault-'||tag,'{"synthetic_test":true}');
 link:='https://www.teamtastic.events/virtual-holiday-party?utm_content='||token;
 begin
   perform public.save_organic_review_draft(o,'QA useful response',link);
   raise exception 'Expected injected status-save fault';
 exception when check_violation then null; end;
 if exists(select 1 from public.organic_response_drafts where opportunity_id=o) or (select status from public.organic_opportunities where id=o)<>'scored' then raise exception 'Partial draft write escaped rollback'; end if;
 if not exists(select 1 from public.organic_drafts_needing_recovery(sid,80,25) where id=o) then raise exception 'Failed draft not recoverable'; end if;
 update public.organic_opportunities set fingerprint='qa-research-'||tag where id=o;
 r:=public.save_organic_review_draft(o,'QA useful response',link);d:=(r->>'draft_id')::uuid;
 if r->>'saved'<>'true' or (select status from public.organic_opportunities where id=o)<>'drafted' then raise exception 'Atomic save failed'; end if;
 r:=public.save_organic_review_draft(o,'Duplicate changed content',link);
 if r->>'existing'<>'true' or (select count(*) from public.organic_response_drafts where opportunity_id=o)<>1 or (select body_text from public.organic_response_drafts where id=d)<>'QA useful response' then raise exception 'Replay replaced draft'; end if;
 if exists(select 1 from public.organic_drafts_needing_recovery(sid,80,25) where id=o) then raise exception 'Existing draft retried'; end if;
 update public.organic_response_drafts set body_text='Owner edited',status='approved',reviewed_by='qa',reviewed_at=now() where id=d;
 update public.organic_opportunities set status='approved' where id=o;
 r:=public.save_organic_review_draft(o,'Must not replace owner text',link);
 if r->>'saved'<>'false' or (select body_text from public.organic_response_drafts where id=d)<>'Owner edited' then raise exception 'Approved work overwritten'; end if;
 update public.organic_response_drafts set status='rejected' where id=d;
 update public.organic_opportunities set status='review' where id=o;
 r:=public.save_organic_review_draft(o,'Must not revive rejected text',link);
 if (select status from public.organic_response_drafts where id=d)<>'rejected' or (select count(*) from public.organic_response_drafts where opportunity_id=o)<>1 then raise exception 'Rejected draft revived'; end if;
 update public.organic_opportunities set status='dismissed' where id=o;
 r:=public.save_organic_review_draft(o,'Must not revive dismissed opportunity',link);if r->>'saved'<>'false' then raise exception 'Dismissed opportunity revived'; end if;
 -- Legacy false drafted state is discoverable and repairable.
 insert into public.organic_opportunities(source_id,source_url,excerpt,status,intent_score,recommended_page,fingerprint,raw_data)
 values(sid,'https://example.invalid/qa/legacy','QA only','drafted',90,'/virtual-holiday-party','qa-research-legacy-'||tag,'{"synthetic_test":true}') returning id,tracking_token into o,token;
 if not exists(select 1 from public.organic_drafts_needing_recovery(sid,80,25) where id=o) then raise exception 'Legacy missing draft not recoverable'; end if;
 perform public.save_organic_review_draft(o,'Recovered review draft','https://www.teamtastic.events/virtual-holiday-party?utm_content='||token);
 if(select count(*) from public.organic_response_drafts where opportunity_id=o)<>1 then raise exception 'Legacy recovery failed'; end if;
 if exists(select 1 from public.organic_drafts_needing_recovery(sid,80,0)) then raise exception 'Recovery zero limit ignored'; end if;
end $$;
reset role;
alter table public.organic_opportunities drop constraint qa_organic_draft_failure;
do $$begin if(select hash from qa_research_controls) is distinct from(select md5(to_jsonb(c)::text) from public.system_config c where id=true)then raise exception 'Control state changed';end if;end$$;
rollback;
select 'PASS: disabled sources, service-only access, atomic failed save, retry, legacy recovery, deduplication, reviewed/rejected/dismissed preservation and unchanged controls; all fixtures rolled back' evidence;
