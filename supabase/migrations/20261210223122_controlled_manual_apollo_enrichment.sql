-- Website-only, individually approved contact enrichment. No activation or secrets seeded.
alter table public.system_config
 add column manual_apollo_enrichment_enabled boolean not null default false,
 add column manual_apollo_enrichment_credit_cost integer check(manual_apollo_enrichment_credit_cost=1),
 add column manual_apollo_enrichment_rate_verified_at timestamptz;

create table public.manual_apollo_enrichments(
 id uuid primary key default gen_random_uuid(),
 candidate_id uuid not null unique references public.apollo_candidates(id),
 search_id uuid not null references public.protected_lead_searches(id),
 person_id text not null,
 candidate_updated_at timestamptz not null,
 employee_min integer not null, employee_max integer not null,
 purpose text not null check(length(trim(purpose)) between 20 and 1000),
 max_credits integer not null check(max_credits=1),
 credit_cost integer not null check(credit_cost=1),
 rate_verified_at timestamptz not null,
 approved_by text not null,
 prepare_receipt_id uuid not null unique references public.eddie_action_receipts(id),
 run_receipt_id uuid unique references public.eddie_action_receipts(id),
 status text not null default 'approved' check(status in('approved','queued','attempting','accepted','completed','no_match','blocked','uncertain')),
 response jsonb, result jsonb, last_error text,
 approved_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '15 minutes',
 queued_at timestamptz,attempted_at timestamptz,completed_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index manual_apollo_review on public.manual_apollo_enrichments(created_at desc);
alter table public.manual_apollo_enrichments enable row level security;
revoke all on public.manual_apollo_enrichments from public,anon,authenticated;
grant select,insert,update on public.manual_apollo_enrichments to service_role;
create trigger manual_apollo_touch before update on public.manual_apollo_enrichments for each row execute function automation.touch_updated_at();

-- Extend, never replace, the existing action allowlist (including campaign/social actions).
do $guard$
declare expression text;
begin
 select pg_get_expr(conbin,conrelid) into expression from pg_constraint
 where conrelid='public.eddie_action_receipts'::regclass and conname='eddie_action_receipts_action_type_check';
 if expression is null then raise exception 'Existing Eddie action constraint required';end if;
 alter table public.eddie_action_receipts drop constraint eddie_action_receipts_action_type_check;
 execute format('alter table public.eddie_action_receipts add constraint eddie_action_receipts_action_type_check check ((%s) or action_type in (%L,%L,%L))',expression,'prepare_apollo_contact_enrichment','run_approved_apollo_enrichment','recover_apollo_enrichment_result');
end;$guard$;

create function public.approve_manual_apollo_enrichment(p_candidate_id uuid,p_candidate_updated_at timestamptz,p_rate_verified_at timestamptz,p_max_credits integer,p_purpose text,p_receipt_id uuid,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.system_config%rowtype;c public.apollo_candidates%rowtype;s public.protected_lead_searches%rowtype;r public.manual_apollo_enrichments%rowtype;
begin
 select * into cfg from public.system_config where id=true;
 if not coalesce(cfg.master_enabled,false) or cfg.manual_apollo_enrichment_credit_cost is distinct from 1
  or p_max_credits is distinct from 1 or cfg.manual_apollo_enrichment_rate_verified_at is distinct from p_rate_verified_at
  or p_rate_verified_at is null or p_rate_verified_at>now() or p_rate_verified_at<now()-interval '1 day'
  then raise exception 'Current verified one-credit rate and explicit cap required';end if;
 if not exists(select 1 from public.eddie_action_receipts where id=p_receipt_id and actor_email=lower(trim(p_actor)) and action_type='prepare_apollo_contact_enrichment' and status='started') then raise exception 'Owner confirmation required';end if;
 select * into c from public.apollo_candidates where id=p_candidate_id for update;
 select * into s from public.protected_lead_searches where id=nullif(c.discovery_query->>'protected_search_id','')::uuid;
 if c.id is null or c.updated_at is distinct from p_candidate_updated_at or c.status not in('discovered','selected')
  or s.status is distinct from 'completed' or s.provider is distinct from 'apollo' or s.approved_by is distinct from lower(trim(p_actor))
  or s.locations is distinct from array['United States']::text[] then raise exception 'Unchanged owner-approved US candidate required';end if;
 insert into public.manual_apollo_enrichments(candidate_id,search_id,person_id,candidate_updated_at,employee_min,employee_max,purpose,max_credits,credit_cost,rate_verified_at,approved_by,prepare_receipt_id)
 values(c.id,s.id,c.apollo_person_id,c.updated_at,s.employee_min,s.employee_max,trim(p_purpose),1,1,p_rate_verified_at,lower(trim(p_actor)),p_receipt_id) returning * into r;
 return jsonb_build_object('id',r.id,'status',r.status,'max_credits',r.max_credits,'expires_at',r.expires_at,'provider_called',false);
end;$$;

create function public.queue_manual_apollo_enrichment(p_request_id uuid,p_expected_updated_at timestamptz,p_receipt_id uuid,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.system_config%rowtype;r public.manual_apollo_enrichments%rowtype;url text;secret text;request_id bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended('manual-apollo-enrichment-budget',0));
 select * into cfg from public.system_config where id=true;
 select * into r from public.manual_apollo_enrichments where id=p_request_id for update;
 if r.id is null or r.status<>'approved' or r.approved_by<>lower(trim(p_actor)) or r.updated_at is distinct from p_expected_updated_at or r.expires_at<=now() then raise exception 'Unchanged unexpired owner approval required';end if;
 if not coalesce(cfg.master_enabled,false) or not cfg.manual_apollo_enrichment_enabled or cfg.phase3_enrichment_enabled or cfg.prospecting_enabled or cfg.outbound_mode is distinct from 'off'
  or cfg.manual_apollo_enrichment_credit_cost is distinct from r.credit_cost or cfg.manual_apollo_enrichment_rate_verified_at is distinct from r.rate_verified_at
  or r.rate_verified_at<now()-interval '1 day' or r.rate_verified_at>now() then raise exception 'Manual enrichment disabled or quoted rate changed';end if;
 if not exists(select 1 from public.eddie_action_receipts where id=p_receipt_id and actor_email=r.approved_by and action_type='run_approved_apollo_enrichment' and status='started') then raise exception 'Separate run confirmation required';end if;
 if not exists(select 1 from public.apollo_candidates where id=r.candidate_id and updated_at=r.candidate_updated_at and apollo_person_id=r.person_id and status in('discovered','selected')) then raise exception 'Candidate changed';end if;
 if exists(select 1 from public.manual_apollo_enrichments where queued_at >= (date_trunc('day',now() at time zone 'America/New_York') at time zone 'America/New_York')) then raise exception 'One-contact daily budget reserved';end if;
 select decrypted_secret into url from vault.decrypted_secrets where name='phase3_apollo_enrichment_function_url' limit 1;
 select decrypted_secret into secret from vault.decrypted_secrets where name='phase3_apollo_enrichment_webhook_secret' limit 1;
 if url is null or secret is null or url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/process-apollo-enrichment$' then raise exception 'Approved worker configuration missing';end if;
 url:=regexp_replace(url,'/process-apollo-enrichment$','/enrich-approved-apollo-contact');
 update public.manual_apollo_enrichments set status='queued',run_receipt_id=p_receipt_id,queued_at=now() where id=r.id;
 select net.http_post(url:=url,headers:=jsonb_build_object('Content-Type','application/json','x-webhook-secret',secret),body:=jsonb_build_object('request_id',r.id,'receipt_id',p_receipt_id),timeout_milliseconds:=30000) into request_id;
 return jsonb_build_object('queued',true,'id',r.id,'request_id',request_id,'max_credits',1,'send_enabled',false);
end;$$;

create function public.claim_manual_apollo_enrichment(p_request_id uuid,p_receipt_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.system_config%rowtype;r public.manual_apollo_enrichments%rowtype;
begin
 select * into cfg from public.system_config where id=true;
 select * into r from public.manual_apollo_enrichments where id=p_request_id for update;
 if r.id is null or r.status<>'queued' or r.run_receipt_id is distinct from p_receipt_id or r.attempted_at is not null
  then return jsonb_build_object('allowed',false);end if;
 if not cfg.master_enabled or not cfg.manual_apollo_enrichment_enabled or cfg.phase3_enrichment_enabled or cfg.prospecting_enabled or cfg.outbound_mode is distinct from 'off'
  or cfg.manual_apollo_enrichment_credit_cost is distinct from r.credit_cost or cfg.manual_apollo_enrichment_rate_verified_at is distinct from r.rate_verified_at
  or r.rate_verified_at<now()-interval '1 day' or r.rate_verified_at>now() or r.expires_at<=now()
  or not exists(select 1 from public.apollo_candidates where id=r.candidate_id and updated_at=r.candidate_updated_at and apollo_person_id=r.person_id and status in('discovered','selected')) then
  update public.manual_apollo_enrichments set status='blocked',last_error='approval_policy_or_candidate_changed_before_attempt',completed_at=now(),
   result=jsonb_build_object('id',r.id,'status','blocked','provider_called',false,'send_enabled',false) where id=r.id;
  return jsonb_build_object('allowed',false);
 end if;
 update public.manual_apollo_enrichments set status='attempting',attempted_at=now() where id=r.id;
 return jsonb_build_object('allowed',true,'id',r.id,'person_id',r.person_id,'maximum_requests',1,'reserved_credits',1);
end;$$;

create function public.record_manual_apollo_enrichment(p_request_id uuid,p_response jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare r public.manual_apollo_enrichments%rowtype;safe jsonb;org jsonb;
begin
 select * into r from public.manual_apollo_enrichments where id=p_request_id for update;
 if r.id is null then raise exception 'Request missing';end if;
 if p_response is null or p_response='null'::jsonb then safe:='null'::jsonb;
 else
  if jsonb_typeof(p_response)<>'object' or p_response->>'id' is distinct from r.person_id then raise exception 'Exact provider identity required';end if;
  select coalesce(jsonb_object_agg(key,to_jsonb(left(value,1000))),'{}'::jsonb) into safe from jsonb_each_text(p_response) where key=any(array['id','email','email_status','first_name','last_name','name','title','linkedin_url','match_confidence']);
  if jsonb_typeof(p_response->'organization')='object' then
   select coalesce(jsonb_object_agg(key,to_jsonb(left(value,1000))),'{}'::jsonb) into org from jsonb_each_text(p_response->'organization') where key=any(array['id','primary_domain','website_url','name','industry','estimated_num_employees','country']);
  else org:='{}'::jsonb;end if;
  safe:=safe||jsonb_build_object('organization',org);
 end if;
 if r.status in('accepted','completed','no_match','blocked') then
  if r.response is distinct from safe then raise exception 'Saved provider response changed';end if;return;
 end if;
 if r.status not in('attempting','uncertain') or r.attempted_at is null then raise exception 'Provider claim required';end if;
 update public.manual_apollo_enrichments set response=safe,status='accepted',last_error=null where id=r.id;
end;$$;

create function public.hold_manual_apollo_enrichment(p_request_id uuid,p_reason text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 update public.manual_apollo_enrichments set status=case when status='attempting' then 'uncertain' else status end,last_error=left(p_reason,200)
 where id=p_request_id and status in('attempting','accepted','uncertain');
end;$$;

create function public.finalize_manual_apollo_enrichment(p_request_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
<<f>>
declare r public.manual_apollo_enrichments%rowtype;c public.apollo_candidates%rowtype;person jsonb;org jsonb;
 email text;domain text;size integer;title text;co uuid;p uuid;existing public.prospects%rowtype;score jsonb;result jsonb;terminal text;task_id uuid;
begin
 select * into r from public.manual_apollo_enrichments where id=p_request_id for update;
 if r.id is null then raise exception 'Request missing';end if;
 if r.status in('completed','no_match','blocked') then return r.result||jsonb_build_object('replayed',true);end if;
 if r.status<>'accepted' or r.response is null then raise exception 'Saved result required; do not repeat provider request';end if;
 select * into c from public.apollo_candidates where id=r.candidate_id for update;
 if c.id is null or c.apollo_person_id is distinct from r.person_id or c.updated_at is distinct from r.candidate_updated_at then raise exception 'Candidate changed; saved result held for review';end if;
 person:=r.response;org:=coalesce(person->'organization','{}');email:=nullif(lower(btrim(person->>'email')),'');
 domain:=nullif(regexp_replace(lower(coalesce(nullif(org->>'primary_domain',''),org->>'website_url','')),'^(https?://)?(www\.)?([^/:]+).*$','\3'),'');
 size:=case when coalesce(org->>'estimated_num_employees','')~'^\d{1,9}$' then (org->>'estimated_num_employees')::integer else 0 end;
 title:=coalesce(nullif(person->>'title',''),c.job_title,'');
 terminal:='no_match';
 if person<>'null'::jsonb and person->>'id'=r.person_id and lower(person->>'email_status')='verified'
  and email~'^[^[:space:]@]+@[^[:space:]@]+$' and split_part(email,'@',2)=domain and domain~'^[a-z0-9]([a-z0-9.-]*[a-z0-9])?[.][a-z]{2,}$'
  and domain<>all(array['gmail.com','yahoo.com','outlook.com','hotmail.com','icloud.com','aol.com','proton.me','protonmail.com'])
  and size between r.employee_min and r.employee_max and lower(coalesce(org->>'country','')) in('united states','united states of america','usa','us')
  and coalesce(person->>'match_confidence','high') not in('low','none')
  and title~*'(people|human resources|\mhr\M|employee|office manager|chief of staff|workplace)' then
  perform pg_advisory_xact_lock(hashtextextended('apollo-domain:'||domain,0));
  perform pg_advisory_xact_lock(hashtextextended('manual-apollo-email:'||email,0));
  select * into existing from public.prospects where email_normalized=f.email for update;
  select id into co from public.companies where companies.domain=f.domain;
  if exists(select 1 from public.suppression_list where email_normalized=f.email)
   or (existing.id is not null and (existing.status in('suppressed','not_interested','converted','disqualified') or existing.company_id is distinct from co
    or not exists(select 1 from public.production_record_classification_status where record_type='prospect' and record_id=existing.id and classification='research_seed'))) then terminal:='blocked';
  else
   if co is null then
    insert into public.companies(name,domain,website_url,industry,employee_count,lifecycle_stage,source,metadata)
    values(coalesce(nullif(org->>'name',''),c.company_name,'Unknown company'),domain,org->>'website_url',org->>'industry',size,'prospect','apollo',jsonb_build_object('manual_enrichment_id',r.id)) returning id into co;
   end if;
   p:=existing.id;
   if p is null then
    insert into public.prospects(company_id,first_name,last_name,full_name,email,job_title,linkedin_url,source,status,metadata)
    values(co,person->>'first_name',person->>'last_name',coalesce(person->>'name',c.full_name),email,title,person->>'linkedin_url','apollo','researching',jsonb_build_object('apollo_person_id',r.person_id,'manual_enrichment_id',r.id,'email_status','verified')) returning id into p;
    insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence)
    values('prospect',p,'research_seed','Individually approved enrichment; human review required.','automation:manual-apollo-enrichment',jsonb_build_object('request_id',r.id));
   end if;
   score:=public.score_prospect(p);
   if score->>'scored' is distinct from 'true' then raise exception 'Scoring blocked; saved result held for review';end if;
   update public.apollo_candidates set status='enriched',company_domain=domain,company_employee_count=size,provider_summary=provider_summary||'{"verified_work_email":true,"manual_enrichment":true}' where id=c.id;
   insert into public.tasks(prospect_id,title,description,priority,source,fingerprint,due_at)
   values(p,'Review individually enriched research contact','Request '||r.id||'. Check identity, company fit and score. No outreach is approved.','normal','manual_apollo_enrichment','manual-apollo:'||r.id,now()) returning id into task_id;
   terminal:='completed';
  end if;
 end if;
 result:=jsonb_build_object('id',r.id,'status',terminal,'matched',terminal='completed','prospect_id',p,'company_id',co,'score',score,'review_task_id',task_id,'research_only',true,'needs_human_review',true,'maximum_reserved_credits',1,'actual_credits',null,'billing_verified',false,'send_enabled',false);
 update public.manual_apollo_enrichments set status=terminal,result=f.result,completed_at=now(),last_error=null where id=r.id;
 return result;
end;$$;

revoke all on function public.approve_manual_apollo_enrichment(uuid,timestamptz,timestamptz,integer,text,uuid,text),public.queue_manual_apollo_enrichment(uuid,timestamptz,uuid,text),public.claim_manual_apollo_enrichment(uuid,uuid),public.record_manual_apollo_enrichment(uuid,jsonb),public.hold_manual_apollo_enrichment(uuid,text),public.finalize_manual_apollo_enrichment(uuid) from public,anon,authenticated;
grant execute on function public.approve_manual_apollo_enrichment(uuid,timestamptz,timestamptz,integer,text,uuid,text),public.queue_manual_apollo_enrichment(uuid,timestamptz,uuid,text),public.claim_manual_apollo_enrichment(uuid,uuid),public.record_manual_apollo_enrichment(uuid,jsonb),public.hold_manual_apollo_enrichment(uuid,text),public.finalize_manual_apollo_enrichment(uuid) to service_role;
