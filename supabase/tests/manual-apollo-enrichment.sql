-- Append to the proposed migration inside BEGIN/ROLLBACK. Never commit this test.
-- pg_net dispatches only after COMMIT; queued test HTTP rows are rolled back.
create temp table manual_qa_results(label text,passed boolean);
create function pg_temp.manual_check(label text,ok boolean) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'Manual enrichment check failed: %',label;end if;insert into manual_qa_results values(label,true);end;$$;
do $qa$
<<manual_apollo_enrichment>>
declare source_id uuid:=gen_random_uuid(); candidate_id uuid:=gen_random_uuid(); candidate2 uuid:=gen_random_uuid();
 source_receipt uuid:=gen_random_uuid(); prep uuid:=gen_random_uuid(); prep2 uuid:=gen_random_uuid(); run_receipt uuid:=gen_random_uuid(); run2 uuid:=gen_random_uuid();
 request_id uuid; request2 uuid; q jsonb; r jsonb; r2 jsonb; response jsonb; candidate_time timestamptz; owner text:='owner-manual-qa@example.invalid';
 person text:='qa-manual-'||gen_random_uuid(); domain text:='qa-manual-'||gen_random_uuid()||'.invalid';
 p uuid; co uuid; mode text; c uuid; pr uuid; rid uuid; em text; snap jsonb; before_name text;
begin
 perform pg_temp.manual_check('manual default is off and no verified price is assumed',(select not manual_apollo_enrichment_enabled and manual_apollo_enrichment_credit_cost is null and manual_apollo_enrichment_rate_verified_at is null from public.system_config where id=true));
 perform pg_temp.manual_check('table is backend only',not has_table_privilege('anon','public.manual_apollo_enrichments','select') and not has_table_privilege('authenticated','public.manual_apollo_enrichments','insert'));
 perform pg_temp.manual_check('new functions are service only',not has_function_privilege('anon','public.claim_manual_apollo_enrichment(uuid,uuid)','execute') and not has_function_privilege('authenticated','public.finalize_manual_apollo_enrichment(uuid)','execute') and has_function_privilege('service_role','public.finalize_manual_apollo_enrichment(uuid)','execute'));
 perform pg_temp.manual_check('old action allowlist retained',exists(select 1 from pg_constraint where conrelid='public.eddie_action_receipts'::regclass and pg_get_expr(conbin,conrelid) like '%start_sales_campaign_research%' and pg_get_expr(conbin,conrelid) like '%publish_social_item%'));
 insert into public.eddie_action_receipts(id,actor_email,action_type,status) values(source_receipt,owner,'prepare_apollo_search','completed'),(prep,owner,'prepare_apollo_contact_enrichment','started'),(prep2,owner,'prepare_apollo_contact_enrichment','started'),(run_receipt,owner,'run_approved_apollo_enrichment','started'),(run2,owner,'run_approved_apollo_enrichment','started');
 insert into public.protected_lead_searches(id,provider,audience_name,business_purpose,titles,industry_keywords,seniorities,locations,employee_min,employee_max,max_contacts,status,prepare_receipt_id,approved_by)
 values(source_id,'apollo','EDDY QA manual test','Synthetic manual enrichment only; no paid provider call.',array['HR Director'],array['software'],array['director'],array['United States'],50,500,2,'completed',source_receipt,owner);
 insert into public.apollo_candidates(id,apollo_person_id,first_name,full_name,job_title,company_name,discovery_query)
 values(candidate_id,person,'QA','EDDY QA Manual','Human Resources Director','EDDY QA Company',jsonb_build_object('protected_search_id',source_id)),(candidate2,person||'-2','QA','EDDY QA Manual2','HR Director','EDDY QA Company2',jsonb_build_object('protected_search_id',source_id));
 select updated_at into candidate_time from public.apollo_candidates where id=candidate_id;
 begin perform public.approve_manual_apollo_enrichment(candidate_id,candidate_time,now(),1,'Synthetic owner-approved QA enrichment.',prep,owner);raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 perform pg_temp.manual_check('unverified rate blocks approval',(select count(*) from public.manual_apollo_enrichments)=0);
 -- Only new manual-policy fields change in this uncommitted test. All normal controls remain off.
 update public.system_config set manual_apollo_enrichment_credit_cost=1,manual_apollo_enrichment_rate_verified_at=now() where id=true;
 begin perform public.approve_manual_apollo_enrichment(candidate_id,candidate_time,now(),2,'Synthetic owner-approved QA enrichment.',prep,owner);raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 perform pg_temp.manual_check('above-budget approval refused',(select count(*) from public.manual_apollo_enrichments)=0);
 begin perform public.approve_manual_apollo_enrichment(candidate_id,candidate_time,now(),1,'Synthetic owner-approved QA enrichment.',prep,'other@example.invalid');raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 perform pg_temp.manual_check('wrong owner receipt refused',(select count(*) from public.manual_apollo_enrichments)=0);
 r:=public.approve_manual_apollo_enrichment(candidate_id,candidate_time,now(),1,'Synthetic owner-approved QA enrichment.',prep,owner);request_id:=(r->>'id')::uuid;
 perform pg_temp.manual_check('first confirmation saves only approval',r->>'status'='approved' and r->>'provider_called'='false');
 begin perform public.approve_manual_apollo_enrichment(candidate_id,candidate_time,now(),1,'Synthetic owner-approved QA enrichment.',prep2,owner);raise exception 'unexpected';exception when unique_violation then null;end;
 perform pg_temp.manual_check('candidate cannot acquire a second billed approval',(select count(*) from public.manual_apollo_enrichments m where m.candidate_id=manual_apollo_enrichment.candidate_id)=1);
 select updated_at into candidate_time from public.manual_apollo_enrichments where id=request_id;
 begin perform public.queue_manual_apollo_enrichment(request_id,candidate_time,run_receipt,owner);raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 perform pg_temp.manual_check('manual switch remains closed',(select status from public.manual_apollo_enrichments where id=request_id)='approved');
 update public.system_config set manual_apollo_enrichment_enabled=true where id=true;
 update public.manual_apollo_enrichments set expires_at=now()-interval '1 second' where id=request_id;
 begin perform public.queue_manual_apollo_enrichment(request_id,candidate_time,run_receipt,owner);raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 perform pg_temp.manual_check('expired approval cannot run',(select queued_at from public.manual_apollo_enrichments where id=request_id) is null);
 update public.manual_apollo_enrichments set expires_at=now()+interval '15 minutes' where id=request_id;
 update public.system_config set manual_apollo_enrichment_rate_verified_at=now()-interval '2 days' where id=true;
 begin perform public.queue_manual_apollo_enrichment(request_id,candidate_time,run_receipt,owner);raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 perform pg_temp.manual_check('stale or changed quote cannot run',(select queued_at from public.manual_apollo_enrichments where id=request_id) is null);
 update public.system_config set manual_apollo_enrichment_rate_verified_at=now() where id=true;
 begin perform public.queue_manual_apollo_enrichment(request_id,candidate_time,prep,owner);raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 perform pg_temp.manual_check('run needs a separate matching receipt',(select queued_at from public.manual_apollo_enrichments where id=request_id) is null);
 q:=public.queue_manual_apollo_enrichment(request_id,candidate_time,run_receipt,owner);
 perform pg_temp.manual_check('one uncommitted dispatch is reserved',q->>'queued'='true' and exists(select 1 from net.http_request_queue where id=(q->>'request_id')::bigint));
 begin perform public.queue_manual_apollo_enrichment(request_id,candidate_time,run_receipt,owner);raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 select updated_at into candidate_time from public.apollo_candidates where id=candidate2;
 r2:=public.approve_manual_apollo_enrichment(candidate2,candidate_time,now(),1,'Synthetic second contact for budget denial.',prep2,owner);request2:=(r2->>'id')::uuid;
 select updated_at into candidate_time from public.manual_apollo_enrichments where id=request2;
 begin perform public.queue_manual_apollo_enrichment(request2,candidate_time,run2,owner);raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 perform pg_temp.manual_check('daily reservation blocks another contact',(select queued_at from public.manual_apollo_enrichments where id=request2) is null);
 r:=public.claim_manual_apollo_enrichment(request_id,run2);perform pg_temp.manual_check('wrong receipt cannot claim',r->>'allowed'='false');
 r:=public.claim_manual_apollo_enrichment(request_id,run_receipt);perform pg_temp.manual_check('exact queued approval claims once',r->>'allowed'='true' and r->>'person_id'=person);
 r:=public.claim_manual_apollo_enrichment(request_id,run_receipt);perform pg_temp.manual_check('repeat worker cannot bill twice',r->>'allowed'='false');
 perform public.hold_manual_apollo_enrichment(request_id,'synthetic_timeout_do_not_resubmit');
 r:=public.claim_manual_apollo_enrichment(request_id,run_receipt);perform pg_temp.manual_check('uncertain result cannot resubmit',r->>'allowed'='false' and (select status from public.manual_apollo_enrichments where id=request_id)='uncertain');
 response:=jsonb_build_object('id',person,'email',' QA@'||upper(domain)||' ','email_status','verified','first_name','QA','last_name','Manual','name','EDDY QA Manual','title','Human Resources Director','phone_numbers',jsonb_build_array('MUST NOT STORE'),'personal_emails',jsonb_build_array('private@example.invalid'),'organization',jsonb_build_object('website_url','https://www.'||domain||'/about','name','EDDY QA Company','estimated_num_employees',100,'country','United States','industry','software','phone','MUST NOT STORE'));
 perform public.record_manual_apollo_enrichment(request_id,response);
 perform public.record_manual_apollo_enrichment(request_id,response);
 perform pg_temp.manual_check('receipt is sanitized and replayable',exists(select 1 from public.manual_apollo_enrichments m where m.id=request_id and m.status='accepted' and not(m.response ? 'phone_numbers') and not(m.response ? 'personal_emails') and not((m.response->'organization') ? 'phone')));
 begin perform public.record_manual_apollo_enrichment(request_id,jsonb_set(response,'{email}','"changed@example.invalid"'));raise exception 'unexpected';exception when others then if sqlerrm='unexpected' then raise;end if;end;
 r:=public.finalize_manual_apollo_enrichment(request_id);p:=(r->>'prospect_id')::uuid;co:=(r->>'company_id')::uuid;
 perform pg_temp.manual_check('normalized work contact and company captured',r->>'status'='completed' and exists(select 1 from public.prospects where id=p and email_normalized='qa@'||domain and company_id=co) and (select count(*) from public.companies where companies.domain=manual_apollo_enrichment.domain)=1);
 perform pg_temp.manual_check('contact remains a research seed',exists(select 1 from public.production_record_classification_status where record_type='prospect' and record_id=p and classification='research_seed'));
 perform pg_temp.manual_check('actual scoring and history saved',(r->'score'->>'score')::numeric=60 and (r->'score'->>'intent_fit')::numeric=0 and (select count(*) from public.prospect_score_history where prospect_id=p and score=60)=1);
 perform pg_temp.manual_check('owner review task exists without outreach',(select count(*) from public.tasks where prospect_id=p and source='manual_apollo_enrichment')=1 and not exists(select 1 from public.messages where prospect_id=p) and not exists(select 1 from public.leads where prospect_id=p));
 r:=public.finalize_manual_apollo_enrichment(request_id);
 perform pg_temp.manual_check('finalization replay creates no extra score/contact/task',r->>'replayed'='true' and (select count(*) from public.prospect_score_history where prospect_id=p)=1 and (select count(*) from public.tasks where prospect_id=p and source='manual_apollo_enrichment')=1 and (select count(*) from public.prospects where email_normalized='qa@'||domain)=1);
 perform pg_temp.manual_check('billing remains explicitly unknown',r->'actual_credits'='null'::jsonb and r->>'billing_verified'='false');
 -- Result-only fixtures exercise rejection paths; no second provider dispatch.
 foreach mode in array array['unmatched','unverified','wrong_domain','personal','outside_size','outside_country','low_confidence','suppressed','production_existing'] loop
  c:=gen_random_uuid();pr:=gen_random_uuid();em:='qa-'||mode||'@'||domain;
  insert into public.apollo_candidates(id,apollo_person_id,first_name,job_title,company_name,discovery_query) values(c,person||mode,'QA','HR Director','EDDY QA Company',jsonb_build_object('protected_search_id',source_id));
  insert into public.eddie_action_receipts(id,actor_email,action_type,status) values(pr,owner,'prepare_apollo_contact_enrichment','started');
  select updated_at into candidate_time from public.apollo_candidates where id=c;
  r:=public.approve_manual_apollo_enrichment(c,candidate_time,now(),1,'Synthetic saved-result validation only.',pr,owner);rid:=(r->>'id')::uuid;
  update public.manual_apollo_enrichments set status='attempting',attempted_at=now() where id=rid;
  snap:=jsonb_set(jsonb_set(response,'{id}',to_jsonb(person||mode)),'{email}',to_jsonb(em));
  if mode='unmatched' then snap:='null'::jsonb;end if;
  if mode='unverified' then snap:=jsonb_set(snap,'{email_status}','"unknown"');end if;
  if mode='wrong_domain' then snap:=jsonb_set(snap,'{email}','"qa@other.invalid"');end if;
  if mode='personal' then snap:=jsonb_set(jsonb_set(snap,'{email}','"qa@gmail.com"'),'{organization,primary_domain}','"gmail.com"');end if;
  if mode='outside_size' then snap:=jsonb_set(snap,'{organization,estimated_num_employees}','5000');end if;
  if mode='outside_country' then snap:=jsonb_set(snap,'{organization,country}','"Canada"');end if;
  if mode='low_confidence' then snap:=jsonb_set(snap,'{match_confidence}','"low"');end if;
  if mode='suppressed' then insert into public.suppression_list(email,reason,source) values(em,'unsubscribe','qa_manual_enrichment');end if;
  if mode='production_existing' then
   insert into public.prospects(company_id,email,full_name,job_title,source,status) values(co,em,'EDDY QA untouched production record','HR Director','manual','researching');
   select full_name into before_name from public.prospects where email_normalized=em;
  end if;
  perform public.record_manual_apollo_enrichment(rid,snap);r:=public.finalize_manual_apollo_enrichment(rid);
  perform pg_temp.manual_check('saved-result safeguard '||mode,r->>'status'=case when mode in('suppressed','production_existing') then 'blocked' else 'no_match' end);
  if mode='production_existing' then perform pg_temp.manual_check('existing production contact was not changed',(select full_name=before_name from public.prospects where email_normalized=em));
  else perform pg_temp.manual_check('no contact for rejected result '||mode,not exists(select 1 from public.prospects where email_normalized=em));end if;
 end loop;
 -- A paused manual policy records why a queued-but-unattempted request stopped.
 update public.manual_apollo_enrichments set status='queued',run_receipt_id=run2,queued_at=now() where id=request2;
 update public.system_config set manual_apollo_enrichment_enabled=false where id=true;
 r:=public.claim_manual_apollo_enrichment(request2,run2);
 perform pg_temp.manual_check('paused policy stops before provider and records blocked state',r->>'allowed'='false' and (select status='blocked' and attempted_at is null and result->>'provider_called'='false' from public.manual_apollo_enrichments where id=request2));
 perform pg_temp.manual_check('automatic sending and other controls remain off',(select not phase3_enrichment_enabled and not phase3_scoring_enabled and not prospecting_enabled and outbound_mode='off' and not social_master_enabled and not advertising_master_enabled and not google_ads_write_enabled and not meta_ads_write_enabled from public.system_config where id=true));
end;$qa$;
select jsonb_build_object('passed',bool_and(passed),'count',count(*),'checks',jsonb_agg(to_jsonb(r))) from manual_qa_results r;
