begin;
create temp table qa_apollo_controls as select md5(to_jsonb(c)::text) hash from public.system_config c where id=true;
alter table public.enrichment_requests add constraint qa_apollo_terminal_fault check(not(request_payload->>'qa_fault'='true' and status='completed')) not valid;
set local role service_role;
do $$
declare camp uuid:=gen_random_uuid();run uuid:=gen_random_uuid();erun uuid:=gen_random_uuid();cand uuid;req uuid;person_id text;tag text:=gen_random_uuid()::text;response jsonb;r jsonb;request jsonb;v_email text;
begin
 if public.apollo_discovery_window(30,0,1,1,null)<>'{"limit":1,"page":1}'::jsonb or public.apollo_discovery_window(30,0,1,3,10)<>'{"limit":1,"page":21}'::jsonb or public.apollo_discovery_window(30,0,2,2,3)<>'{"limit":2,"page":2}'::jsonb or public.apollo_discovery_window(30,0,0,1,null)->>'limit'<>'0' or public.apollo_discovery_window(30,29,10,1,null)->>'limit'<>'1' then raise exception 'Per-run, lifetime or changing-page window incorrect';end if;
 if has_function_privilege('anon','public.finalize_apollo_provider_result(uuid)','execute') or has_function_privilege('authenticated','public.begin_apollo_provider_attempt(uuid,text)','execute') then raise exception 'Browser Apollo access';end if;
 insert into public.eddie_campaigns(id,name,offer,landing_path,assets,created_by,approved_by,approved_at,research_status,targeting,candidate_limit)
 values(camp,'QA Apollo recovery','Synthetic QA offer only','/virtual-team-building','{}','qa','qa',now(),'researching', '{"employee_min":25,"employee_max":250,"titles":["people"],"seniorities":["manager"],"locations":["United States"]}',2);
 insert into public.source_runs(id,provider,run_type,status) values(run,'apollo','apollo_enrichment','started'),(erun,'apollo','apollo_enrichment','started');
 r:=public.begin_apollo_provider_attempt(run,'discovery');if r->>'allowed'='true' then raise exception 'Discovery off gate bypass';end if;
 r:=public.begin_apollo_provider_attempt(erun,'enrichment');if r->>'allowed'='true' then raise exception 'Enrichment off gate bypass';end if;
 -- Seed only synthetic provider receipts. No switch is ever enabled.
 select jsonb_build_object('campaign',to_jsonb(c),'page',1,'limit',1) into request from public.eddie_campaigns c where id=camp;
 insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(run,'discovery',camp,request);
 response:=jsonb_build_array(jsonb_build_object('apollo_person_id','qa-'||tag,'company_name','QA Company','discovery_query','{}'::jsonb));
 begin perform public.record_apollo_provider_result(run,response||response);raise exception 'Over-limit response accepted';exception when raise_exception then if sqlerrm='Over-limit response accepted' then raise;end if;end;
 begin perform public.record_apollo_provider_result(run,null);raise exception 'Missing receipt accepted';exception when check_violation then null;end;
 perform public.record_apollo_provider_result(run,response);
 r:=public.finalize_apollo_provider_result(run);perform public.finalize_apollo_provider_result(run);
 if r->>'created'<>'1' or (select count(*) from public.apollo_candidates where discovery_query->>'campaign_id'=camp::text)<>1 then raise exception 'Search replay/cap failed: result %, candidates %',r,(select jsonb_agg(to_jsonb(x)) from public.apollo_candidates x where apollo_person_id='qa-'||tag);end if;
 if not exists(select 1 from public.eddie_campaigns where id=camp and discovery_page=2 and discovery_page_size=1) then raise exception 'Search page not committed';end if;
 perform public.finish_apollo_followon(run);
 select id,apollo_person_id into cand,person_id from public.apollo_candidates where apollo_person_id='qa-'||tag;
 insert into public.enrichment_requests(provider,request_kind,status,apollo_candidate_id,attempts,request_payload)
 values('apollo','person_enrichment','processing',cand,1,jsonb_build_object('campaign_id',camp,'claimed_by_run_id',erun,'qa_fault',true)) returning id into req;
 select jsonb_build_object('campaign',to_jsonb(c),'requests',jsonb_build_array(jsonb_build_object('id',req,'apollo_candidates',jsonb_build_object('apollo_person_id',person_id)))) into request from public.eddie_campaigns c where id=camp;
 insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(erun,'enrichment',camp,request);
 v_email:='qa@qa-'||tag||'.invalid';response:=jsonb_build_array(jsonb_build_object('id',person_id,'email',v_email,'email_status','verified','title','People operations manager','name','QA recovery contact','organization',jsonb_build_object('primary_domain','qa-'||tag||'.invalid','name','QA recovery company','estimated_num_employees',100)));
 perform public.record_apollo_provider_result(erun,response);
 begin perform public.finalize_apollo_provider_result(erun);raise exception 'Expected terminal receipt failure';exception when check_violation then null;end;
 if exists(select 1 from public.prospects where email_normalized=v_email) or exists(select 1 from public.companies where domain='qa-'||tag||'.invalid') or (select status from public.apollo_candidates where id=cand)<>'discovered' or (select status from public.apollo_provider_attempts where run_id=erun)<>'accepted' then raise exception 'Partial enrichment state escaped rollback';end if;
 update public.enrichment_requests set request_payload=request_payload-'qa_fault' where id=req;
 r:=public.finalize_apollo_provider_result(erun);perform public.finalize_apollo_provider_result(erun);
 if r->>'completed'<>'1' or (select count(*) from public.prospects where email_normalized=v_email)<>1 then raise exception 'Recovery or deduplication failed';end if;
 if not exists(select 1 from public.production_record_classification_status s join public.prospects p on p.id=s.record_id where s.record_type='prospect' and p.email_normalized=v_email and s.classification='research_seed') then raise exception 'Research contact promoted';end if;
 if not exists(select 1 from public.enrichment_requests where id=req and status='completed' and prospect_id is not null and company_id is not null) or not exists(select 1 from public.apollo_candidates where id=cand and status='enriched') then raise exception 'Atomic terminal records missing';end if;
 perform public.finish_apollo_followon(erun);
 -- A timeout remains held, without another paid claim.
 insert into public.source_runs(provider,run_type,status) values('apollo','apollo_enrichment','started') returning id into erun;
 insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(erun,'enrichment',camp,'{}');
 perform public.fail_apollo_provider_attempt(erun,'QA timeout',true);
 if(select status from public.apollo_provider_attempts where run_id=erun)<>'uncertain' then raise exception 'Uncertain paid request reopened';end if;
end $$;
do $$
declare mode text;camp uuid;run uuid;cand uuid;req uuid;tag text:=gen_random_uuid()::text;personid text;email_address text;domain_name text;request jsonb;response jsonb;r jsonb;
begin
 foreach mode in array array['no_match','suppressed','excluded','wrong_domain'] loop
   camp:=gen_random_uuid();run:=gen_random_uuid();personid:='qa-apollo-'||mode||tag;domain_name:='qa-'||mode||tag||'.invalid';email_address:='qa@'||domain_name;
   insert into public.eddie_campaigns(id,name,offer,landing_path,assets,created_by,targeting)
   values(camp,'QA terminal branches','Synthetic terminal branch QA offer','/virtual-team-building','{}','qa',jsonb_build_object('employee_min',25,'employee_max',250,'excluded_domains',case when mode='excluded' then jsonb_build_array(domain_name) else '[]'::jsonb end));
   insert into public.source_runs(id,provider,run_type,status) values(run,'apollo','apollo_enrichment','started');
   insert into public.apollo_candidates(apollo_person_id,company_name) values(personid,'QA terminal company') returning id into cand;
   insert into public.enrichment_requests(provider,request_kind,status,apollo_candidate_id,attempts,request_payload)
   values('apollo','person_enrichment','processing',cand,1,jsonb_build_object('campaign_id',camp,'claimed_by_run_id',run)) returning id into req;
   select jsonb_build_object('campaign',to_jsonb(c),'requests',jsonb_build_array(jsonb_build_object('id',req,'apollo_candidates',jsonb_build_object('apollo_person_id',personid)))) into request from public.eddie_campaigns c where id=camp;
   insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(run,'enrichment',camp,request);
   if mode='suppressed' then insert into public.suppression_list(email,reason,source) values(email_address,'unsubscribe','qa-apollo');end if;
   response:=case when mode='no_match' then '[]'::jsonb else jsonb_build_array(jsonb_build_object('id',personid,'email',email_address,'email_status','verified','title','People operations','organization',jsonb_build_object('primary_domain',case when mode='wrong_domain' then 'other.invalid' else domain_name end,'estimated_num_employees',100))) end;
   perform public.record_apollo_provider_result(run,response);r:=public.finalize_apollo_provider_result(run);
   if mode in ('suppressed','excluded') and (r->>'suppressed'<>'1' or (select status from public.apollo_candidates where id=cand)<>'rejected') then raise exception 'Suppression/exclusion receipt failed: %',mode;end if;
   if mode in ('no_match','wrong_domain') and (r->>'no_match'<>'1' or (select status from public.enrichment_requests where id=req)<>'no_match') then raise exception 'No-match receipt failed: %',mode;end if;
   if exists(select 1 from public.prospects where email_normalized=email_address) then raise exception 'Rejected/unverified person saved';end if;
   perform public.finish_apollo_followon(run);
 end loop;
end $$;
reset role;
alter table public.enrichment_requests drop constraint qa_apollo_terminal_fault;
do $$begin if(select hash from qa_apollo_controls) is distinct from(select md5(to_jsonb(c)::text) from public.system_config c where id=true)then raise exception 'Controls changed';end if;end$$;
rollback;
select 'PASS: off gates, service-only access, result bounds, search replay/page commit, atomic enrichment failure, result-only recovery, duplicate prevention, research-seed classification, suppression/exclusion/no-match receipts and uncertain paid-request hold; all fixtures rolled back' evidence;
