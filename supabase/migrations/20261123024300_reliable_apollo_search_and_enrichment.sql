-- Website Apollo workers only; no controls, provider calls, Stripe or Game/Host changes.
alter table public.eddie_campaigns add column discovery_page_size integer check(discovery_page_size between 1 and 25);
create table public.apollo_provider_attempts(
 run_id uuid primary key references public.source_runs(id),
 kind text not null check(kind in ('discovery','enrichment')),
 campaign_id uuid not null references public.eddie_campaigns(id),
 request jsonb not null,
 response jsonb,
 status text not null default 'pending' check(status in ('pending','accepted','recorded','failed','uncertain')),
 result jsonb,
 followon_pending boolean not null default false,
 last_error text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index apollo_one_inflight_campaign on public.apollo_provider_attempts(campaign_id,kind) where status in ('pending','accepted','uncertain');
create index apollo_receipt_recovery on public.apollo_provider_attempts(kind,created_at) where status='accepted';
alter table public.apollo_provider_attempts enable row level security;
create policy apollo_attempt_backend_only on public.apollo_provider_attempts to service_role using(true) with check(true);
revoke all on public.apollo_provider_attempts from public,anon,authenticated;
grant select,insert,update on public.apollo_provider_attempts to service_role;

create function public.apollo_discovery_window(p_candidate_limit integer,p_existing integer,p_run_limit integer,p_page integer,p_previous_size integer)
returns jsonb language sql immutable security invoker set search_path='' as $$
 with bounded as (select greatest(0,least(10,coalesce(p_run_limit,0),coalesce(p_candidate_limit,0)-greatest(0,coalesce(p_existing,0)))) lim)
 select jsonb_build_object('limit',lim,'page',case when lim=0 then 1 else ((greatest(1,coalesce(p_page,1))-1)*greatest(1,coalesce(p_previous_size,10)))/lim+1 end) from bounded;
$$;
revoke all on function public.apollo_discovery_window(integer,integer,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.apollo_discovery_window(integer,integer,integer,integer,integer) to service_role;

create function public.begin_apollo_provider_attempt(p_run_id uuid,p_kind text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.system_config%rowtype;c public.eddie_campaigns%rowtype; existing integer; lim integer; page integer; requests jsonb; snap jsonb;
begin
 select * into cfg from public.system_config where id=true for update;
 if not cfg.master_enabled or (p_kind='discovery' and not cfg.phase3_apollo_discovery_enabled) or (p_kind='enrichment' and not cfg.phase3_enrichment_enabled) then return jsonb_build_object('allowed',false,'reason','apollo_disabled');end if;
 if p_kind not in ('discovery','enrichment') then raise exception 'Unsupported Apollo operation';end if;
 select * into c from public.eddie_campaigns where id=cfg.active_sales_campaign_id for update;
 if c.id is null or c.approved_at is null or c.research_status<>'researching' then return jsonb_build_object('allowed',false,'reason','campaign_research_disabled');end if;
 if exists(select 1 from public.apollo_provider_attempts where campaign_id=c.id and kind=p_kind and (status in ('pending','accepted','uncertain') or followon_pending)) then return jsonb_build_object('allowed',false,'reason','provider_attempt_requires_recovery');end if;
 if not exists(select 1 from public.source_runs where id=p_run_id and provider='apollo' and status='started') then raise exception 'Started Apollo run required';end if;
 if p_kind='discovery' then
   select count(*) into existing from public.apollo_candidates where discovery_query->>'campaign_id'=c.id::text;
   snap:=public.apollo_discovery_window(c.candidate_limit,existing,cfg.phase3_apollo_results_per_run,c.discovery_page,c.discovery_page_size);
   lim:=(snap->>'limit')::integer;
   if lim=0 then return jsonb_build_object('allowed',false,'reason','campaign_or_run_candidate_limit');end if;
   -- Preserve the provider offset when a batch size changes. Overlap is deduped;
   -- a failed run never consumes a page and concurrent runs cannot claim it twice.
   page:=(snap->>'page')::integer;
   snap:=jsonb_build_object('campaign',to_jsonb(c),'page',page,'limit',lim);
 else
   requests:=public.claim_campaign_enrichments(p_run_id);
   if jsonb_array_length(requests)=0 then return jsonb_build_object('allowed',false,'reason','queue_empty_or_daily_cap');end if;
   snap:=jsonb_build_object('campaign',to_jsonb(c),'requests',requests);
 end if;
 insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(p_run_id,p_kind,c.id,snap);
 insert into public.tasks(title,description,priority,source,fingerprint,due_at)
 values('Check Apollo result recovery','Run '||p_run_id||'. Repair saved results only. Do not repeat an uncertain paid enrichment request.','high','apollo_result_recovery','apollo-result:'||p_run_id,now()+interval '15 minutes');
 return snap||jsonb_build_object('allowed',true);
end;$$;

create function public.record_apollo_provider_result(p_run_id uuid,p_response jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare a public.apollo_provider_attempts%rowtype;
begin
 select * into a from public.apollo_provider_attempts where run_id=p_run_id for update;
 if a.run_id is null or jsonb_typeof(p_response)<>'array' then raise exception 'Apollo attempt and array response required';end if;
 if a.status in ('accepted','recorded') then
   if a.response is distinct from p_response then raise exception 'Apollo receipt changed';end if;return;
 end if;
 if a.status not in ('pending','uncertain') then raise exception 'Apollo attempt not recoverable';end if;
 if (a.kind='discovery' and jsonb_array_length(p_response)>(a.request->>'limit')::integer) or jsonb_array_length(p_response)>100 then raise exception 'Apollo response exceeds claim';end if;
 update public.apollo_provider_attempts set response=p_response,status='accepted',last_error=null,updated_at=now() where run_id=p_run_id;
end;$$;

create function public.fail_apollo_provider_attempt(p_run_id uuid,p_error text,p_uncertain boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 update public.apollo_provider_attempts set status=case when status='pending' then case when p_uncertain then 'uncertain' else 'failed' end else status end,last_error=left(p_error,2000),updated_at=now() where run_id=p_run_id and status<>'recorded';
 update public.source_runs set status='failed',error=left(p_error,2000),completed_at=now() where id=p_run_id and status<>'completed';
 update public.tasks set status='completed',updated_at=now() where fingerprint='apollo-result:'||p_run_id and source='apollo_result_recovery'
   and exists(select 1 from public.apollo_provider_attempts where run_id=p_run_id and status='failed');
end;$$;

create function public.finalize_apollo_provider_result(p_run_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
<<f>>
declare a public.apollo_provider_attempts%rowtype; c public.eddie_campaigns%rowtype; item jsonb; person jsonb; org jsonb; target jsonb;
 req public.enrichment_requests%rowtype;cand public.apollo_candidates%rowtype;
 co uuid; p uuid; email text; domain text; size integer; excluded boolean; created integer:=0; completed integer:=0; no_match integer:=0; suppressed integer:=0; n integer; remaining integer; used integer:=0;
begin
 select * into a from public.apollo_provider_attempts where run_id=p_run_id for update;
 if a.run_id is null or a.status not in ('accepted','recorded') then raise exception 'Saved Apollo result required';end if;
 if a.status='recorded' then return a.result||jsonb_build_object('duplicate',true);end if;
 select * into c from public.eddie_campaigns where id=a.campaign_id for update;
 if c.id is null then raise exception 'Campaign missing';end if;
 target:=a.request->'campaign'->'targeting';
 if a.kind='discovery' then
   if c.approved_at is null or c.research_status<>'researching' then raise exception 'Campaign paused; saved discovery results held for review';end if;
   select greatest(0,c.candidate_limit-count(*)) into remaining from public.apollo_candidates where discovery_query->>'campaign_id'=c.id::text;
   for item in select value from jsonb_array_elements(a.response) loop
     exit when created>=remaining;
     if nullif(item->>'apollo_person_id','') is null then continue;end if;
     insert into public.apollo_candidates(apollo_person_id,apollo_organization_id,first_name,last_name,full_name,job_title,linkedin_url,location,company_name,company_domain,company_employee_count,discovery_query,provider_summary)
     values(item->>'apollo_person_id',item->>'apollo_organization_id',item->>'first_name',item->>'last_name',item->>'full_name',item->>'job_title',item->>'linkedin_url',item->>'location',item->>'company_name',item->>'company_domain',(item->>'company_employee_count')::integer,
       (case when jsonb_typeof(item->'discovery_query')='object' then item->'discovery_query' else '{}'::jsonb end)||jsonb_build_object('campaign_id',c.id),case when jsonb_typeof(item->'provider_summary')='object' then item->'provider_summary' else '{}'::jsonb end) on conflict(apollo_person_id) do nothing;
     get diagnostics n=row_count;created:=created+n;
   end loop;
   update public.eddie_campaigns set discovery_page=(a.request->>'page')::integer+1,discovery_page_size=(a.request->>'limit')::integer where id=c.id;
   a.result:=jsonb_build_object('returned',jsonb_array_length(a.response),'created',created,'duplicates',jsonb_array_length(a.response)-created);
 else
   for item in select value from jsonb_array_elements(a.request->'requests') loop
     select * into req from public.enrichment_requests where id=(item->>'id')::uuid for update;
     select * into cand from public.apollo_candidates where id=req.apollo_candidate_id for update;
     if req.id is null or cand.id is null or req.status<>'processing' or req.request_payload->>'claimed_by_run_id' is distinct from p_run_id::text or req.request_payload->>'campaign_id' is distinct from a.campaign_id::text or cand.apollo_person_id is distinct from item->'apollo_candidates'->>'apollo_person_id' then raise exception 'Enrichment claim changed';end if;
     select count(*) into n from jsonb_array_elements(a.response) x where x->>'id'=cand.apollo_person_id;
     if n>1 then raise exception 'Ambiguous provider person identity';end if;
     select value into person from jsonb_array_elements(a.response) where value->>'id'=cand.apollo_person_id;
     email:=nullif(lower(btrim(person->>'email')),'');org:=coalesce(person->'organization','{}');
     domain:=nullif(regexp_replace(lower(coalesce(org->>'primary_domain',org->>'website_url','')),'^(https?://)?(www\.)?([^/:]+).*$', '\3'),'');
     size:=case when coalesce(org->>'estimated_num_employees','')~'^\d{1,9}$' then (org->>'estimated_num_employees')::integer else 0 end;
     excluded:=exists(select 1 from jsonb_array_elements_text(coalesce(target->'excluded_domains','[]')) x where domain=x or right(domain,length(x)+1)='.'||x);
     if email is not null and exists(select 1 from public.suppression_list where email_normalized=f.email) then
       update public.enrichment_requests set status='completed',response_summary='{"matched":true,"suppressed":true}',last_error=null where id=req.id;
       update public.apollo_candidates set status='rejected',provider_summary=provider_summary||'{"suppressed":true}' where id=cand.id;suppressed:=suppressed+1;continue;
     end if;
     if excluded then
       update public.enrichment_requests set status='completed',response_summary='{"matched":true,"excluded_company":true}',last_error=null where id=req.id;
       update public.apollo_candidates set status='rejected' where id=cand.id;suppressed:=suppressed+1;continue;
     end if;
     if person is null or email is null or lower(person->>'email_status') is distinct from 'verified' or domain is null or split_part(email,'@',2)<>domain
       or size<coalesce((target->>'employee_min')::integer,25) or size>coalesce((target->>'employee_max')::integer,2000)
       or coalesce(person->>'title',cand.job_title,'')!~*'(people|human resources|\mhr\M|employee|executive assistant|office manager|chief of staff|workplace)' then
       update public.enrichment_requests set status='no_match',response_summary='{"reason":"verified_work_contact_or_campaign_fit_missing"}',last_error=null where id=req.id;
       update public.apollo_candidates set status='selected' where id=cand.id;no_match:=no_match+1;continue;
     end if;
     -- Serialize matching company/email records across independent campaigns.
     perform pg_advisory_xact_lock(hashtextextended('apollo-domain:'||domain,0));
     select id into co from public.companies where companies.domain=f.domain;
     if co is null then
       insert into public.companies(name,domain,website_url,industry,employee_count,headquarters,linkedin_url,lifecycle_stage,source,metadata)
       values(coalesce(nullif(org->>'name',''),cand.company_name,'Unknown company'),domain,org->>'website_url',org->>'industry',nullif(size,0),concat_ws(', ',org->>'city',org->>'state',org->>'country'),org->>'linkedin_url','prospect','apollo',jsonb_build_object('apollo_organization_id',coalesce(org->>'id',cand.apollo_organization_id))) returning id into co;
     end if;
     select id into p from public.prospects where email_normalized=f.email;
     if p is null then
       insert into public.prospects(company_id,first_name,last_name,full_name,email,job_title,linkedin_url,source,status,metadata)
       values(co,coalesce(person->>'first_name',cand.first_name),coalesce(person->>'last_name',cand.last_name),coalesce(person->>'name',cand.full_name),email,coalesce(person->>'title',cand.job_title),coalesce(person->>'linkedin_url',cand.linkedin_url),'apollo','researching',jsonb_build_object('apollo_person_id',cand.apollo_person_id,'email_status','verified','campaign_id',c.id)) returning id into p;
       insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence)
       values('prospect',p,'research_seed','Apollo contacts remain research seeds until trusted human review.','automation:process-apollo-enrichment',jsonb_build_object('apollo_person_id',cand.apollo_person_id,'discovery_only',true));
     end if;
     update public.enrichment_requests set prospect_id=p,company_id=co,status='completed',response_summary='{"matched":true,"verified_work_email":true,"email_status":"verified"}',last_error=null where id=req.id;
     update public.apollo_candidates set status='enriched',company_domain=domain,company_employee_count=size,provider_summary=provider_summary||'{"verified_work_email":true,"email_status":"verified"}' where id=cand.id;
     completed:=completed+1;
   end loop;
   a.result:=jsonb_build_object('processed',jsonb_array_length(a.request->'requests'),'completed',completed,'no_match',no_match,'suppressed',suppressed,'maximum_possible_credits',jsonb_array_length(a.request->'requests'));
 end if;
 update public.source_runs set status='completed',records_scanned=case when a.kind='discovery' then jsonb_array_length(a.response) else jsonb_array_length(a.request->'requests') end,records_created=case when a.kind='discovery' then created else completed end,completed_at=now(),error=null,decision=decision||a.result||jsonb_build_object('send_enabled',false,'provider_attempt_recorded',true) where id=p_run_id;
 update public.apollo_provider_attempts set status='recorded',result=a.result,followon_pending=true,last_error=null,updated_at=now() where run_id=p_run_id;
 return a.result;
end;$$;

create function public.finish_apollo_followon(p_run_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 update public.apollo_provider_attempts set followon_pending=false,updated_at=now() where run_id=p_run_id and status='recorded';
 if not found then raise exception 'Recorded Apollo result required';end if;
 update public.tasks set status='completed',updated_at=now() where source='apollo_result_recovery' and fingerprint='apollo-result:'||p_run_id;
end;$$;
revoke all on function public.finish_apollo_followon(uuid) from public,anon,authenticated;
grant execute on function public.finish_apollo_followon(uuid) to service_role;

revoke all on function public.begin_apollo_provider_attempt(uuid,text),public.record_apollo_provider_result(uuid,jsonb),public.fail_apollo_provider_attempt(uuid,text,boolean),public.finalize_apollo_provider_result(uuid) from public,anon,authenticated;
grant execute on function public.begin_apollo_provider_attempt(uuid,text),public.record_apollo_provider_result(uuid,jsonb),public.fail_apollo_provider_attempt(uuid,text,boolean),public.finalize_apollo_provider_result(uuid) to service_role;
