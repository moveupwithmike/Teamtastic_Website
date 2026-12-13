-- Run with proposed migration inside BEGIN/ROLLBACK. Never COMMIT; pg_net dispatch is deferred until commit.

create temp table batch_qa_results(label text,passed boolean);
create function pg_temp.batch_check(label text,ok boolean) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'Batch check failed: %',label;end if;insert into batch_qa_results values(label,true);end;$$;
do $qa$
declare b uuid:=gen_random_uuid(); search uuid:=gen_random_uuid(); sr uuid:=gen_random_uuid();
 c uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
 req uuid[]:=array[]::uuid[]; prep uuid; rr uuid[]:=array[]::uuid[];
 t timestamptz; result jsonb; q jsonb; i int; owner text:='batch-qa@example.invalid'; basehash text;
begin
 select md5(to_jsonb(s)::text) into basehash from public.system_config s where id=true;
 perform pg_temp.batch_check('new tables default closed and backend only',
  not has_table_privilege('anon','public.manual_apollo_batches','select')
  and not has_table_privilege('authenticated','public.manual_apollo_batch_contacts','update')
  and not has_function_privilege('anon','public.manual_apollo_batch_allows(uuid,text)','execute')
  and not has_function_privilege('authenticated','public.manual_apollo_batch_allows(uuid,text)','execute')
  and has_function_privilege('service_role','public.manual_apollo_batch_allows(uuid,text)','execute'));
 insert into public.eddie_action_receipts(id,actor_email,action_type,status) values(sr,owner,'prepare_apollo_search','completed');
 insert into public.protected_lead_searches(id,provider,audience_name,business_purpose,titles,industry_keywords,seniorities,locations,employee_min,employee_max,max_contacts,status,prepare_receipt_id,approved_by)
 values(search,'apollo','EDDY QA bounded batch','Rollback-only bounded batch checks; no provider calls.',array['HR Director'],array['software'],array['director'],array['United States'],50,500,4,'completed',sr,owner);
 update public.system_config set manual_apollo_enrichment_enabled=true,manual_apollo_enrichment_credit_cost=1,manual_apollo_enrichment_rate_verified_at=now() where id=true;
 for i in 1..4 loop
  prep:=gen_random_uuid();rr:=array_append(rr,gen_random_uuid());
  insert into public.apollo_candidates(id,apollo_person_id,first_name,job_title,company_name,discovery_query)
  values(c[i],'qa-batch-'||c[i],'QA','HR Director','EDDY QA Batch',jsonb_build_object('protected_search_id',search));
  insert into public.eddie_action_receipts(id,actor_email,action_type,status) values(prep,owner,'prepare_apollo_contact_enrichment','started'),(rr[i],owner,'run_approved_apollo_enrichment','started');
  select updated_at into t from public.apollo_candidates where id=c[i];
  result:=public.approve_manual_apollo_enrichment(c[i],t,now(),1,'EDDY QA rollback-only bounded batch approval.',prep,owner);
  req:=array_append(req,(result->>'id')::uuid);
 end loop;
 begin insert into public.manual_apollo_batches(approved_by,purpose,max_credits,expires_at) values(owner,'EDDY QA rejects four credits.',4,now()+interval '1 hour');raise exception 'unexpected allowed';exception when check_violation then null;end;
 perform pg_temp.batch_check('above-three credit batch rejected',not exists(select 1 from public.manual_apollo_batches where max_credits>3));
 insert into public.manual_apollo_batches(id,approved_by,purpose,max_credits,expires_at)
 values(b,owner,'EDDY QA explicit three contacts only.',3,now()+interval '1 hour');
 for i in 1..3 loop
  insert into public.manual_apollo_batch_contacts(batch_id,candidate_id,person_id,candidate_updated_at,sequence)
  select b,id,apollo_person_id,updated_at,i from public.apollo_candidates where id=c[i];
 end loop;
 perform pg_temp.batch_check('inactive batch denies',not public.manual_apollo_batch_allows(req[1],owner));
 update public.manual_apollo_batches set active=true where id=b;
 perform pg_temp.batch_check('first explicit member allowed',public.manual_apollo_batch_allows(req[1],owner));
 perform pg_temp.batch_check('out of scope contact denied by batch',not public.manual_apollo_batch_allows(req[4],owner));
 perform pg_temp.batch_check('wrong actor denied',not public.manual_apollo_batch_allows(req[1],'other@example.invalid'));
 perform pg_temp.batch_check('second cannot run before first',not public.manual_apollo_batch_allows(req[2],owner));
 begin update public.manual_apollo_batch_contacts set verified_credits=1 where candidate_id=c[1];raise exception 'unexpected allowed';exception when check_violation then null;end;
 perform pg_temp.batch_check('billing attestation requires evidence',(select verified_credits is null from public.manual_apollo_batch_contacts where candidate_id=c[1]));
 -- Represents first already settled/charged contact. No provider dispatch for this fixture.
 update public.manual_apollo_enrichments set status='completed',queued_at=now(),attempted_at=now(),completed_at=now(),run_receipt_id=rr[1] where id=req[1];
 perform pg_temp.batch_check('missing first charge proof blocks second',not public.manual_apollo_batch_allows(req[2],owner));
 update public.manual_apollo_batch_contacts set verified_credits=1,billing_evidence='EDDY QA independent ledger charge evidence.' where candidate_id=c[1];
 perform pg_temp.batch_check('existing first reservation counted and second allowed',public.manual_apollo_batch_allows(req[2],owner));
 update public.manual_apollo_batches set expires_at=now()-interval '1 second',created_at=now()-interval '1 hour' where id=b;
 perform pg_temp.batch_check('expired batch denied',not public.manual_apollo_batch_allows(req[2],owner));
 update public.manual_apollo_batches set expires_at=now()+interval '1 hour' where id=b;
 update public.manual_apollo_batch_contacts set person_id='changed' where candidate_id=c[2];
 perform pg_temp.batch_check('changed approved identity denied',not public.manual_apollo_batch_allows(req[2],owner));
 update public.manual_apollo_batch_contacts set person_id='qa-batch-'||c[2] where candidate_id=c[2];
 select updated_at into t from public.manual_apollo_enrichments where id=req[2];
 begin perform public.queue_manual_apollo_enrichment(req[2],t,rr[2],'other@example.invalid');raise exception 'unexpected allowed';exception when others then if sqlerrm='unexpected allowed' then raise;end if;end;
 perform pg_temp.batch_check('queue preserves wrong owner denial',(select queued_at is null from public.manual_apollo_enrichments where id=req[2]));
 update public.system_config set manual_apollo_enrichment_enabled=false where id=true;
 begin perform public.queue_manual_apollo_enrichment(req[2],t,rr[2],owner);raise exception 'unexpected allowed';exception when others then if sqlerrm='unexpected allowed' then raise;end if;end;
 perform pg_temp.batch_check('queue preserves disabled switch',(select queued_at is null from public.manual_apollo_enrichments where id=req[2]));
 update public.system_config set manual_apollo_enrichment_enabled=true where id=true;
 q:=public.queue_manual_apollo_enrichment(req[2],t,rr[2],owner);
 perform pg_temp.batch_check('second queues despite default daily reservation',q->>'queued'='true' and exists(select 1 from net.http_request_queue where id=(q->>'request_id')::bigint));
 begin perform public.queue_manual_apollo_enrichment(req[2],t,rr[2],owner);raise exception 'unexpected allowed';exception when others then if sqlerrm='unexpected allowed' then raise;end if;end;
 perform pg_temp.batch_check('queued replay denied',not public.manual_apollo_batch_allows(req[2],owner));
 perform pg_temp.batch_check('third waits for second billing/result',not public.manual_apollo_batch_allows(req[3],owner));
 update public.manual_apollo_enrichments set status='uncertain',attempted_at=now() where id=req[2];
 update public.manual_apollo_batch_contacts set verified_credits=1,billing_evidence='EDDY QA one-credit ledger entry.' where candidate_id=c[2];
 perform pg_temp.batch_check('uncertain previous attempt blocks third',not public.manual_apollo_batch_allows(req[3],owner));
 update public.manual_apollo_enrichments set status='completed',completed_at=now() where id=req[2];
 perform pg_temp.batch_check('verified settled second permits third',public.manual_apollo_batch_allows(req[3],owner));
 select updated_at into t from public.manual_apollo_enrichments where id=req[3];
 q:=public.queue_manual_apollo_enrichment(req[3],t,rr[3],owner);
 perform pg_temp.batch_check('third queues within total three reservations',q->>'queued'='true' and (select sum(max_credits) from public.manual_apollo_enrichments where id=any(req[1:3]))=3);
 select updated_at into t from public.manual_apollo_enrichments where id=req[4];
 begin perform public.queue_manual_apollo_enrichment(req[4],t,rr[4],owner);raise exception 'unexpected allowed';exception when others then if sqlerrm not like '%One-contact daily budget reserved%' then raise;end if;end;
 perform pg_temp.batch_check('unlisted fourth retains default daily block',(select queued_at is null from public.manual_apollo_enrichments where id=req[4]));
 update public.manual_apollo_batches set active=false where id=b;
 perform pg_temp.batch_check('closed batch cannot run',not public.manual_apollo_batch_allows(req[3],owner));
 perform pg_temp.batch_check('all automatic restricted controls stay off',(select not phase3_enrichment_enabled and not phase3_scoring_enabled and not prospecting_enabled and outbound_mode='off' and not social_master_enabled and not advertising_master_enabled and not google_ads_write_enabled and not meta_ads_write_enabled from public.system_config where id=true));
end;$qa$;
select jsonb_build_object('passed',bool_and(passed),'count',count(*),'checks',jsonb_agg(to_jsonb(r)),'rollback_only',true) as verification from batch_qa_results r;
