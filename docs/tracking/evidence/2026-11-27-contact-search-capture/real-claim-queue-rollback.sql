begin;
create temp table qa_contact_fixture(payload jsonb);
grant select on qa_contact_fixture to service_role;
insert into qa_contact_fixture values('{"campaign": {"id": "211a115a-3f17-41b9-8281-58c0cedbd0ab", "approved_at": "2026-11-27", "research_status": "researching", "candidate_limit": 2, "targeting": {"titles": ["HR Director"], "seniorities": ["director"], "locations": ["United States"], "employee_min": 25, "employee_max": 250}}, "discoveryRun": "eed7d69a-2684-4586-aa63-0f0b0c9eb75d", "enrichmentRun": "946f82c0-07c8-43a6-97b1-69054aa4bfcf", "personId": "qa-contact-bbb9af01-4d52-473b-b4ef-8028384de5e9", "domain": "qa-contact-bbb9af01-4d52-473b-b4ef-8028384de5e9.invalid", "email": "qa@qa-contact-bbb9af01-4d52-473b-b4ef-8028384de5e9.invalid", "snapshots": {"discovery": [{"apollo_person_id": "qa-contact-bbb9af01-4d52-473b-b4ef-8028384de5e9", "apollo_organization_id": null, "first_name": "QA", "last_name": null, "full_name": "QA", "job_title": "HR Director", "linkedin_url": null, "location": null, "company_name": "EDDY QA Capture Company", "company_domain": null, "company_employee_count": null, "discovery_query": {"campaign_id": "211a115a-3f17-41b9-8281-58c0cedbd0ab", "protected_search_id": null, "audience_name": "Default People and workplace leaders", "business_purpose": "Existing scheduled B2B discovery configuration", "titles": ["HR Director"], "industry_keywords": [], "seniorities": ["director"], "organization_locations": ["United States"], "employee_range": "25,250"}, "provider_summary": {"has_email": true, "email_status": null, "photo_url_present": false}}], "enrichment": [{"id": "qa-contact-bbb9af01-4d52-473b-b4ef-8028384de5e9", "email": " QA@QA-CONTACT-BBB9AF01-4D52-473B-B4EF-8028384DE5E9.INVALID ", "email_status": "verified", "first_name": "QA", "last_name": "Contact", "name": "EDDY QA Capture Contact", "title": "HR Director", "organization": {"website_url": "https://www.qa-contact-bbb9af01-4d52-473b-b4ef-8028384de5e9.invalid/about", "name": "EDDY QA Capture Company", "estimated_num_employees": "100"}}]}, "provider_calls_simulated": 2}'::jsonb);
set local role service_role;
do $$
declare f jsonb;camp uuid;drun uuid;erun uuid;cand uuid;req uuid;prospect uuid;company uuid;r jsonb;request jsonb;address text;
begin
 select payload into f from qa_contact_fixture;
 camp:=(f->'campaign'->>'id')::uuid;drun:=(f->>'discoveryRun')::uuid;erun:=(f->>'enrichmentRun')::uuid;address:=f->>'email';
 insert into public.eddie_campaigns(id,name,offer,landing_path,assets,created_by,approved_by,approved_at,research_status,targeting,candidate_limit)
 values(camp,'EDDY QA contact capture replay','Synthetic contact mapping test only','/virtual-team-building','{}','qa','qa',now(),'researching',f->'campaign'->'targeting',2);
 insert into public.source_runs(id,provider,run_type,status) values(drun,'apollo','apollo_enrichment','started'),(erun,'apollo','apollo_enrichment','started');
 if (public.begin_apollo_provider_attempt(drun,'discovery')->>'allowed')::boolean then raise exception 'Automatic discovery off gate bypassed';end if;
 if (public.begin_apollo_provider_attempt(erun,'enrichment')->>'allowed')::boolean then raise exception 'Automatic enrichment off gate bypassed';end if;
 -- Transaction-local research configuration, invisible to all other sessions.
 -- No dispatch/HTTP function is called; outbound remains Off; everything rolls back.
 update public.system_config set phase3_apollo_discovery_enabled=true,phase3_enrichment_enabled=true,phase3_apollo_results_per_run=1,phase3_apollo_enrichment_daily_cap=5,active_sales_campaign_id=camp where id=true;
 r:=public.begin_apollo_provider_attempt(drun,'discovery');
 if r->>'allowed'<>'true' or r->>'limit'<>'1' then raise exception 'Real discovery claim failed: %',r;end if;
 r:=public.begin_apollo_provider_attempt(drun,'discovery');
 if r->>'allowed'='true' or r->>'reason'<>'provider_attempt_requires_recovery' then raise exception 'In-flight discovery claim was not held';end if;
 perform public.record_apollo_provider_result(drun,f->'snapshots'->'discovery');
 r:=public.finalize_apollo_provider_result(drun);perform public.finalize_apollo_provider_result(drun);
 if r->>'created'<>'1' or (select count(*) from public.apollo_candidates where apollo_person_id=f->>'personId')<>1 then raise exception 'Mapped search snapshot was not captured exactly once';end if;
 select id into cand from public.apollo_candidates where apollo_person_id=f->>'personId';
 if not exists(select 1 from public.apollo_candidates where id=cand and first_name='QA' and last_name is null and job_title='HR Director' and company_domain is null and company_employee_count is null and discovery_query->>'campaign_id'=camp::text) then raise exception 'Minimal search fields were invented or lost';end if;
 if exists(select 1 from public.prospects where email_normalized=address) then raise exception 'Search alone created a contact email';end if;
 perform public.finish_apollo_followon(drun);
 if not exists(select 1 from public.tasks where fingerprint='apollo-result:'||drun and status='completed') then raise exception 'Discovery recovery task did not complete';end if;
 if automation.queue_selected_apollo_candidates()<>1 then raise exception 'Real campaign queue did not select exactly the discovered QA candidate';end if;
 if automation.queue_selected_apollo_candidates()<>0 then raise exception 'Queue replay duplicated requests';end if;
 r:=public.begin_apollo_provider_attempt(erun,'enrichment');
 if r->>'allowed'<>'true' or jsonb_array_length(r->'requests')<>1 then raise exception 'Real enrichment claim failed: %',r;end if;
 select id into req from public.enrichment_requests where apollo_candidate_id=cand and request_payload->>'claimed_by_run_id'=erun::text and status='processing' and attempts=1;
 if req is null then raise exception 'Claimed QA request missing';end if;
 r:=public.begin_apollo_provider_attempt(erun,'enrichment');
 if r->>'allowed'='true' or r->>'reason'<>'provider_attempt_requires_recovery' then raise exception 'In-flight paid request was not held';end if;
 perform public.record_apollo_provider_result(erun,f->'snapshots'->'enrichment');
 r:=public.finalize_apollo_provider_result(erun);perform public.finalize_apollo_provider_result(erun);
 if r->>'completed'<>'1' then raise exception 'Mapped enriched work contact was not accepted: %',r;end if;
 select id,company_id into prospect,company from public.prospects where email_normalized=address;
 if prospect is null or (select count(*) from public.prospects where email_normalized=address)<>1 then raise exception 'Contact save/replay failed';end if;
 if not exists(select 1 from public.prospects where id=prospect and first_name='QA' and last_name='Contact' and full_name='EDDY QA Capture Contact' and job_title='HR Director' and source='apollo' and status='researching') then raise exception 'Contact fields did not survive worker-to-database mapping';end if;
 if not exists(select 1 from public.companies where id=company and domain=f->>'domain' and employee_count=100 and name='EDDY QA Capture Company') then raise exception 'Website domain or numeric employee count did not normalize';end if;
 if not exists(select 1 from public.enrichment_requests where id=req and status='completed' and prospect_id=prospect and company_id=company and response_summary->>'verified_work_email'='true') then raise exception 'Request did not link saved company and person';end if;
 if not exists(select 1 from public.apollo_candidates where id=cand and status='enriched' and company_domain=f->>'domain' and company_employee_count=100) then raise exception 'Candidate completion missing';end if;
 if not exists(select 1 from public.production_record_classification_status where record_type='prospect' and record_id=prospect and classification='research_seed') then raise exception 'Test research contact was promoted';end if;
 if (public.reserve_email_send('prospecting',address)->>'allowed')::boolean then raise exception 'Outbound became available';end if;
 perform public.finish_apollo_followon(erun);
 if not exists(select 1 from public.tasks where fingerprint='apollo-result:'||erun and status='completed') then raise exception 'Enrichment recovery task did not complete';end if;
 if exists(select 1 from public.system_config where id=true and (outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled)) then raise exception 'Outbound controls changed';end if;
end $$;
rollback;
select 'PASS: real gated discovery claim, bounded result capture, actual campaign queue, one-shot enrichment claim, duplicate/concurrent hold, final contact linkage and recovery-task acknowledgement; transaction rolled back' as evidence, (select md5(jsonb_agg(to_jsonb(c) order by id)::text) from public.system_config c)='23b51ca78390989a6b4688d82044e10d' as controls_restored;
