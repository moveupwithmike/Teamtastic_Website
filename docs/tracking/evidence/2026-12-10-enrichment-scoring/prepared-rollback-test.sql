-- EXECUTED successfully on December 10, 2026: 15 assertions; all test writes rolled back.
-- Synthetic provider snapshots; no HTTP/provider call or control activation.
-- Fresh actual worker-mapped snapshots; providers are synthetic. All writes roll back.
begin;
set local statement_timeout='30s';
create temp table acquisition_input(payload jsonb);
insert into acquisition_input values($qa_snapshot${"contact":{"campaign":{"id":"3f308fc9-fd3d-4953-99de-89fd26e18898","approved_at":"2026-11-27","research_status":"researching","candidate_limit":2,"targeting":{"titles":["HR Director"],"seniorities":["director"],"locations":["United States"],"employee_min":25,"employee_max":250}},"discoveryRun":"fef0ea3e-40ac-4b2d-9732-afd58fd5524b","enrichmentRun":"f56c6d83-0a8c-43c1-8b67-e6161e9509f6","personId":"qa-contact-ff40d49c-2eea-46fe-8e5c-3c78cd5aec72","domain":"qa-contact-ff40d49c-2eea-46fe-8e5c-3c78cd5aec72.invalid","email":"qa@qa-contact-ff40d49c-2eea-46fe-8e5c-3c78cd5aec72.invalid","snapshots":{"discovery":[{"apollo_person_id":"qa-contact-ff40d49c-2eea-46fe-8e5c-3c78cd5aec72","apollo_organization_id":null,"first_name":"QA","last_name":null,"full_name":"QA","job_title":"HR Director","linkedin_url":null,"location":null,"company_name":"EDDY QA Capture Company","company_domain":null,"company_employee_count":null,"discovery_query":{"campaign_id":"3f308fc9-fd3d-4953-99de-89fd26e18898","protected_search_id":null,"audience_name":"Default People and workplace leaders","business_purpose":"Existing scheduled B2B discovery configuration","titles":["HR Director"],"industry_keywords":[],"seniorities":["director"],"organization_locations":["United States"],"employee_range":"25,250"},"provider_summary":{"has_email":true,"email_status":null,"photo_url_present":false}}],"enrichment":[{"id":"qa-contact-ff40d49c-2eea-46fe-8e5c-3c78cd5aec72","email":" QA@QA-CONTACT-FF40D49C-2EEA-46FE-8E5C-3C78CD5AEC72.INVALID ","email_status":"verified","first_name":"QA","last_name":"Contact","name":"EDDY QA Capture Contact","title":"HR Director","organization":{"website_url":"https://www.qa-contact-ff40d49c-2eea-46fe-8e5c-3c78cd5aec72.invalid/about","name":"EDDY QA Capture Company","estimated_num_employees":"100"}}]},"provider_calls_simulated":2},"news":{"company":{"id":"5f267216-d8f0-42d0-929b-f1e3a8d5c71d","name":"EDDY QA Enrichment Scoring Company","metadata":{"synthetic_test":true}},"sourceId":"ce1396b4-bda5-4a53-967f-63d64968df6e","runId":"8709c492-3cd3-4609-9b80-bba59feaa446","signals":[{"company_id":"5f267216-d8f0-42d0-929b-f1e3a8d5c71d","signal_type":"office_expansion","source_url":"https://news.example.invalid/office","observed_at":"2026-11-30T20:06:26.675Z","expires_at":"2026-12-30T20:06:26.710Z","strength":0.8,"evidence":"EDDY QA Capture Company opens new office","raw_data":{"provider":"gdelt","language":"English","query_company":"EDDY QA Capture Company"},"fingerprint":"3cf5b2d586233268e92063c738a8ab61a9bb2c2b69919d9f078503e18b8ebeeb"},{"company_id":"5f267216-d8f0-42d0-929b-f1e3a8d5c71d","signal_type":"event_offsite","intent_kind":"company_activity","event_type":"offsite","source_url":"https://news.example.invalid/offsite","observed_at":"2026-11-30T20:06:26.721Z","expires_at":"2026-12-30T20:06:26.721Z","strength":0.4,"evidence":"EDDY QA Capture Company plans a team offsite","raw_data":{"provider":"gdelt","language":"English","query_company":"EDDY QA Capture Company"},"fingerprint":"de57753e558be9cdd2cea721e6238e7d4a968baccebe0b1670c4de65142d361d"}],"companyCheckpoint":{"metadata":{"synthetic_test":true,"signal_checked_at":"2026-11-30T20:06:26.726Z"}},"result":{"configured_company_limit":1,"companies_attempted":1,"companies_completed":1,"stop_reason":"company_limit_completed","discovered":5,"created":2,"duplicates":1,"irrelevant":2,"failed_companies":0,"rate_limited":false,"retry_at":null,"send_enabled":false}}}$qa_snapshot$);
create temp table acquisition_results(test text,passed boolean,detail jsonb);
create function pg_temp.acquisition_check(label text,condition boolean,info jsonb default '{}'::jsonb) returns void language plpgsql as $check$ begin if condition is distinct from true then raise exception 'Acquisition check failed: % (%)',label,info;end if;insert into acquisition_results values(label,true,info);end;$check$;

do $journey$
declare f jsonb;a jsonb;n jsonb;camp uuid;drun uuid;erun uuid;co uuid;p uuid;cand uuid;req uuid;request_snapshot jsonb;r jsonb;item jsonb;ws uuid;deal uuid;blocked uuid:=gen_random_uuid();listed uuid:=gen_random_uuid();recent uuid:=gen_random_uuid();state text;
begin
 select payload into f from acquisition_input;a:=f->'contact';n:=f->'news';camp:=(a->'campaign'->>'id')::uuid;drun:=(a->>'discoveryRun')::uuid;erun:=(a->>'enrichmentRun')::uuid;co:=(n->'company'->>'id')::uuid;
 perform pg_temp.acquisition_check('persistent controls are Off before test',not exists(select 1 from public.system_config where id=true and(outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled or phase3_research_enabled or phase3_enrichment_enabled or phase3_scoring_enabled or phase3_drafting_enabled or warm_relationship_signals_enabled)));
 insert into public.companies(id,name,domain,employee_count,source,metadata) values(co,n->'company'->>'name',a->>'domain',100,'phase3_validation','{"synthetic_test":true}');
 for item in select value from jsonb_array_elements(n->'signals') loop
  insert into public.signals(company_id,signal_type,intent_kind,event_type,source_url,observed_at,expires_at,strength,evidence,raw_data,fingerprint)
  values(co,item->>'signal_type',item->>'intent_kind',item->>'event_type',item->>'source_url',now(),now()+interval '30 days',(item->>'strength')::numeric,item->>'evidence',item->'raw_data',item->>'fingerprint') on conflict(fingerprint) do nothing;
  insert into public.signals(company_id,signal_type,source_url,strength,evidence,fingerprint) values(co,item->>'signal_type',item->>'source_url',(item->>'strength')::numeric,item->>'evidence',item->>'fingerprint') on conflict(fingerprint) do nothing;
 end loop;
 perform pg_temp.acquisition_check('mapped company/event evidence saves once', (select count(*) from public.signals where company_id=co)=2);
 perform pg_temp.acquisition_check('public event news stays unreviewed company activity', exists(select 1 from public.signals s where company_id=co and signal_type='event_offsite' and intent_kind='company_activity' and reviewed_at is null and not public.eddie_reviewed_signal(s.id,co)));
 insert into public.eddie_campaigns(id,name,offer,landing_path,assets,created_by,approved_by,approved_at,research_status,targeting,candidate_limit)
 values(camp,'EDDY QA controlled acquisition','Synthetic data only','/virtual-team-building','{}','qa','qa',now(),'researching',a->'campaign'->'targeting',1);
 insert into public.source_runs(id,provider,run_type,status) values(drun,'apollo','apollo_enrichment','started'),(erun,'apollo','apollo_enrichment','started');
 select jsonb_build_object('campaign',to_jsonb(c),'page',1,'limit',1) into request_snapshot from public.eddie_campaigns c where id=camp;
 insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(drun,'discovery',camp,request_snapshot);
 perform public.record_apollo_provider_result(drun,a->'snapshots'->'discovery');r:=public.finalize_apollo_provider_result(drun);perform public.finalize_apollo_provider_result(drun);
 perform pg_temp.acquisition_check('bounded captured contact survives replay without invention',r->>'created'='1' and (select count(*) from public.apollo_candidates where apollo_person_id=a->>'personId')=1);
 select id into cand from public.apollo_candidates where apollo_person_id=a->>'personId';perform public.finish_apollo_followon(drun);
 insert into public.enrichment_requests(provider,request_kind,status,apollo_candidate_id,attempts,request_payload) values('apollo','person_enrichment','processing',cand,1,jsonb_build_object('campaign_id',camp,'claimed_by_run_id',erun)) returning id into req;
 select jsonb_build_object('campaign',to_jsonb(c),'requests',jsonb_build_array(jsonb_build_object('id',req,'apollo_candidates',jsonb_build_object('apollo_person_id',a->>'personId')))) into request_snapshot from public.eddie_campaigns c where id=camp;
 insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(erun,'enrichment',camp,request_snapshot);
 perform public.record_apollo_provider_result(erun,a->'snapshots'->'enrichment');r:=public.finalize_apollo_provider_result(erun);perform public.finalize_apollo_provider_result(erun);perform public.finish_apollo_followon(erun);
 select prospect_id into p from public.enrichment_requests where id=req;
 perform pg_temp.acquisition_check('enrichment links one normalized work contact to the news company',r->>'completed'='1' and exists(select 1 from public.prospects where id=p and company_id=co and email_normalized=a->>'email') and (select count(*) from public.prospects where company_id=co)=1);
 perform pg_temp.acquisition_check('company domain normalization avoids a duplicate company',(select count(*) from public.companies where domain=a->>'domain')=1);
 perform pg_temp.acquisition_check('research contact is not promoted to production',exists(select 1 from public.production_record_classification_status where record_type='prospect' and record_id=p and classification='research_seed'));
 update public.prospects set metadata=metadata||'{"synthetic_test":true}' where id=p;
 update public.signals set expires_at=now()-interval '1 second' where company_id=co;
 r:=public.score_prospect(p);perform pg_temp.acquisition_check('expired news contributes no score',(r->>'score')::numeric=45 and (r->>'signal_fit')::numeric=0,r);
 update public.signals set expires_at=now()+interval '30 days' where company_id=co;
 r:=public.score_prospect(p);perform pg_temp.acquisition_check('fresh news raises fit score without inventing buyer intent',(r->>'score')::numeric=69 and (r->>'signal_fit')::numeric=24 and (r->>'intent_fit')::numeric=0,r);
 perform pg_temp.acquisition_check('score history agrees with saved contact score',exists(select 1 from public.prospect_score_history where prospect_id=p and score=69) and (select score from public.prospects where id=p)=69);
 insert into public.prospects(id,company_id,email,full_name,job_title,source,status,metadata) values
 (blocked,co,'qa-status-'||co||'@example.invalid','EDDY QA suppressed','People Operations','manual','suppressed','{"synthetic_test":true}'),
 (listed,co,'qa-list-'||co||'@example.invalid','EDDY QA opted out','People Operations','manual','researching','{"synthetic_test":true}'),
 (recent,co,'qa-recent-'||co||'@example.invalid','EDDY QA recent','People Operations','manual','researching','{"synthetic_test":true}');
 insert into public.suppression_list(email,reason,source) values('qa-list-'||co||'@example.invalid','unsubscribe','qa_controlled_acquisition');
 -- Deliberately stale CRM status: the opt-out table must still block every entry path.
 update public.prospects set status='researching' where id=listed;
 r:=public.score_prospect(listed);perform pg_temp.acquisition_check('scoring also honors email-level opt-out',r->>'scored'='false' and r->>'reason'='ineligible_status_or_suppression');

 foreach state in array array['suppressed','not_interested','disqualified'] loop
  update public.prospects set status=state where id=blocked;
  r:=public.score_prospect(blocked);
  perform pg_temp.acquisition_check('scoring blocks status '||state,r->>'scored'='false' and r->>'reason'='ineligible_status_or_suppression',r);
 end loop;
 perform pg_temp.acquisition_check('no messages created for QA contacts',not exists(select 1 from public.messages where prospect_id in(p,blocked,listed,recent)));
end;
$journey$;
select jsonb_build_object('checks',jsonb_agg(to_jsonb(r)),'passed',bool_and(passed),'count',count(*)) as test_results from acquisition_results r;
rollback;
select jsonb_build_object('execution_finished',true,'qa_company_remaining',(select count(*) from public.companies where id='5f267216-d8f0-42d0-929b-f1e3a8d5c71d'::uuid),'qa_candidate_remaining',(select count(*) from public.apollo_candidates where apollo_person_id='qa-contact-ff40d49c-2eea-46fe-8e5c-3c78cd5aec72'),'qa_prospect_remaining',(select count(*) from public.prospects where email_normalized='qa@qa-contact-ff40d49c-2eea-46fe-8e5c-3c78cd5aec72.invalid')) as cleanup_readback;
