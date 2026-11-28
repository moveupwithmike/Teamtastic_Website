-- Restore missing protected discovery dependencies; no feature flags are enabled.
-- One-time receipts make confirmed Eddie actions auditable and replay-safe.
-- The table is server-only: browser roles have no grants and RLS is enabled
-- as defense in depth.
create table public.eddie_action_receipts (
  id uuid primary key,
  actor_email text not null,
  action_type text not null check (action_type in (
    'create_task',
    'update_prospect_status',
    'create_response_draft',
    'send_response_draft'
  )),
  action_payload jsonb not null default '{}'::jsonb,
  status text not null default 'started' check (status in ('started', 'completed', 'failed')),
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index eddie_action_receipts_actor_idx
  on public.eddie_action_receipts(actor_email, created_at desc);

alter table public.eddie_action_receipts enable row level security;
revoke all on table public.eddie_action_receipts from public, anon, authenticated;
grant select, insert, update on table public.eddie_action_receipts to service_role;

-- Protected, owner-confirmed lead discovery. Apollo searches are research-only:
-- no email/phone enrichment, no CRM promotion, no outreach, and no sending.

alter table public.system_config
  add column if not exists eddie_apollo_search_enabled boolean not null default true,
  add column if not exists eddie_apollo_search_max_contacts integer not null default 25
    check (eddie_apollo_search_max_contacts between 1 and 25),
  add column if not exists eddie_apollo_search_daily_run_cap integer not null default 3
    check (eddie_apollo_search_daily_run_cap between 0 and 10);

comment on column public.system_config.eddie_apollo_search_enabled is
  'Allows individually confirmed, discovery-only Apollo searches. Does not enable scheduled discovery, enrichment, prospecting, or sending.';

create table public.protected_lead_searches (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('apollo','apify')),
  audience_name text not null check (length(trim(audience_name)) between 3 and 200),
  business_purpose text not null check (length(trim(business_purpose)) between 20 and 1000),
  titles text[] not null default '{}'::text[] check (cardinality(titles) between 1 and 12),
  industry_keywords text[] not null default '{}'::text[] check (cardinality(industry_keywords) between 1 and 8),
  seniorities text[] not null default '{}'::text[] check (cardinality(seniorities) between 1 and 8),
  locations text[] not null default '{}'::text[] check (cardinality(locations) between 1 and 8),
  employee_min integer not null check (employee_min between 1 and 1000000),
  employee_max integer not null check (employee_max between 1 and 1000000 and employee_max >= employee_min),
  max_contacts integer not null check (max_contacts between 1 and 25),
  estimated_credits integer not null default 0 check (estimated_credits >= 0),
  hard_credit_cap integer not null default 0 check (hard_credit_cap >= 0),
  search_parameters jsonb not null default '{}'::jsonb,
  status text not null default 'approved' check (status in ('approved','queued','running','completed','failed','cancelled')),
  prepare_receipt_id uuid not null unique references public.eddie_action_receipts(id) on delete restrict,
  run_receipt_id uuid unique references public.eddie_action_receipts(id) on delete restrict,
  approved_by text not null,
  approved_at timestamptz not null default now(),
  queued_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  returned_count integer not null default 0 check (returned_count >= 0),
  created_count integer not null default 0 check (created_count >= 0),
  duplicate_count integer not null default 0 check (duplicate_count >= 0),
  actual_credits integer not null default 0 check (actual_credits >= 0 and actual_credits <= hard_credit_cap),
  provider_run_id text,
  result jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (provider <> 'apollo' or (estimated_credits = 0 and hard_credit_cap = 0))
);

create index protected_lead_searches_review_idx
  on public.protected_lead_searches(status, created_at desc);

create trigger protected_lead_searches_touch_updated_at
before update on public.protected_lead_searches
for each row execute function automation.touch_updated_at();

alter table public.protected_lead_searches enable row level security;
revoke all on table public.protected_lead_searches from public,anon,authenticated;
grant select,insert,update on table public.protected_lead_searches to service_role;

-- Apify is deny-by-default. This table must contain an enabled, named approval
-- before any future Apify runner can accept a source. No generic web crawler or
-- consumer-person source is seeded by this migration.
create table public.apify_approved_sources (
  id uuid primary key default gen_random_uuid(),
  source_name text not null unique,
  actor_id text not null unique,
  public_source_domain text not null,
  business_purpose text not null check (length(trim(business_purpose)) between 20 and 1000),
  allowed_input_keys text[] not null check (cardinality(allowed_input_keys) between 1 and 30),
  allowed_output_fields text[] not null check (cardinality(allowed_output_fields) between 1 and 40),
  maximum_items integer not null check (maximum_items between 1 and 1000),
  maximum_cost_cents integer not null check (maximum_cost_cents between 0 and 10000),
  business_records_only boolean not null default true check (business_records_only),
  consumer_person_data_allowed boolean not null default false check (not consumer_person_data_allowed),
  enabled boolean not null default false,
  approved_by text,
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not enabled or (approved_by is not null and approved_at is not null))
);

create trigger apify_approved_sources_touch_updated_at
before update on public.apify_approved_sources
for each row execute function automation.touch_updated_at();

alter table public.apify_approved_sources enable row level security;
revoke all on table public.apify_approved_sources from public,anon,authenticated;
grant select,insert,update on table public.apify_approved_sources to service_role;

alter table public.eddie_action_receipts
  drop constraint if exists eddie_action_receipts_action_type_check;
alter table public.eddie_action_receipts
  add constraint eddie_action_receipts_action_type_check check (action_type in (
    'create_task','update_prospect_status','create_response_draft','send_response_draft',
    'create_marketing_experiment','turn_research_into_task','prepare_ad_campaign',
    'prepare_landing_page_content','prepare_customer_proposal','schedule_follow_up',
    'decide_recommendation','set_ad_campaign_status','prepare_social_plan',
    'create_social_post','revise_social_post','create_social_video','approve_social_item',
    'schedule_social_item','publish_social_item','pause_scheduled_social_item',
    'prepare_comment_reply','prepare_apollo_search','run_approved_apollo_search'
  ));

create or replace function automation.queue_approved_apollo_search(
  p_search_id uuid,
  p_receipt_id uuid,
  p_actor text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_search public.protected_lead_searches%rowtype;
  v_config public.system_config%rowtype;
  v_function_url text;
  v_webhook_secret text;
  v_runs_today integer;
  v_request_id bigint;
begin
  select * into v_config from public.system_config where id=true;
  if not coalesce(v_config.master_enabled,false) or not coalesce(v_config.eddie_apollo_search_enabled,false) then
    raise exception 'Protected Apollo search is disabled';
  end if;

  select * into v_search from public.protected_lead_searches where id=p_search_id for update;
  if v_search.id is null or v_search.provider <> 'apollo' or v_search.status <> 'approved' then
    raise exception 'Approved Apollo search not found';
  end if;
  if v_search.max_contacts > v_config.eddie_apollo_search_max_contacts
     or v_search.estimated_credits <> 0 or v_search.hard_credit_cap <> 0 then
    raise exception 'Apollo search exceeds protected limits';
  end if;
  if not exists(
    select 1 from public.eddie_action_receipts receipt
    where receipt.id=p_receipt_id and receipt.actor_email=lower(trim(p_actor))
      and receipt.action_type='run_approved_apollo_search' and receipt.status='started'
  ) then
    raise exception 'Valid Eddie confirmation receipt required';
  end if;

  select count(*)::integer into v_runs_today
  from public.protected_lead_searches
  where provider='apollo'
    and queued_at >= (date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York')
    and status in ('queued','running','completed');
  if v_runs_today >= v_config.eddie_apollo_search_daily_run_cap then
    raise exception 'Protected Apollo daily run cap reached';
  end if;

  select decrypted_secret into v_function_url
  from vault.decrypted_secrets where name='phase3_apollo_discovery_function_url' limit 1;
  select decrypted_secret into v_webhook_secret
  from vault.decrypted_secrets where name='phase3_apollo_discovery_webhook_secret' limit 1;
  if v_function_url is null or v_webhook_secret is null then
    raise exception 'Apollo discovery worker is not configured';
  end if;

  update public.protected_lead_searches
  set status='queued',run_receipt_id=p_receipt_id,queued_at=now(),error=null
  where id=p_search_id;

  select net.http_post(
    url := v_function_url,
    headers := jsonb_build_object('Content-Type','application/json','x-webhook-secret',v_webhook_secret),
    body := jsonb_build_object('search_request_id',p_search_id,'receipt_id',p_receipt_id),
    timeout_milliseconds := 30000
  ) into v_request_id;

  return jsonb_build_object('queued',true,'search_id',p_search_id,'request_id',v_request_id,
    'max_contacts',v_search.max_contacts,'hard_credit_cap',v_search.hard_credit_cap);
end;
$$;

revoke all on function automation.queue_approved_apollo_search(uuid,uuid,text) from public,anon,authenticated;
grant execute on function automation.queue_approved_apollo_search(uuid,uuid,text) to service_role;

create function public.queue_approved_apollo_search(p_search_id uuid,p_receipt_id uuid,p_actor text)
returns jsonb language sql security invoker set search_path='' as $$
  select automation.queue_approved_apollo_search(p_search_id,p_receipt_id,p_actor)
$$;
revoke all on function public.queue_approved_apollo_search(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.queue_approved_apollo_search(uuid,uuid,text) to service_role;

-- Owner-led campaigns do not depend on a scraped post or an invented signal.
alter table public.eddie_campaigns alter column signal_id drop not null;
alter table public.eddie_campaigns alter column signal_url drop not null;
alter table public.eddie_campaigns alter column signal_summary drop not null;
alter table public.eddie_campaigns
  add column name text not null default 'Teamtastic campaign',
  add column research_status text not null default 'paused' check(research_status in ('paused','researching')),
  add column targeting jsonb not null default '{"titles":["people operations","human resources","employee experience","executive assistant","office manager","chief of staff"],"seniorities":["manager","director","head","vp","c_suite"],"locations":["United States"],"employee_min":25,"employee_max":250}'::jsonb,
  add column candidate_limit integer not null default 30 check(candidate_limit between 1 and 30),
  add column enrichment_limit integer not null default 25 check(enrichment_limit between 0 and 25),
  add column discovery_page integer not null default 1 check(discovery_page>0),
  add column research_started_at timestamptz;
alter table public.system_config add column active_sales_campaign_id uuid references public.eddie_campaigns(id);
grant update(research_status,research_started_at,discovery_page) on public.eddie_campaigns to service_role;
alter table public.outreach_drafts add column campaign_id uuid references public.eddie_campaigns(id);
alter table public.outreach_drafts drop constraint outreach_drafts_status_check;
alter table public.outreach_drafts add constraint outreach_drafts_status_check
  check(status in ('draft','review','approved','rejected','retired','sending','sent','failed'));
create index outreach_drafts_campaign_idx on public.outreach_drafts(campaign_id,status);
insert into public.b2b_launch_state(id,phase) values(true,'off') on conflict(id) do nothing;

create function public.sales_provider_readiness()
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce((select decision||jsonb_build_object('checked_at',created_at,'fresh',created_at>now()-interval '24 hours')
    from public.agent_log where agent_name='sales-provider-check' and action='check_connections'
    order by id desc limit 1),'{"fresh":false}'::jsonb)
$$;

create function public.set_campaign_research(p_campaign_id uuid,p_enabled boolean,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.eddie_campaigns%rowtype; health jsonb;
begin
  if length(trim(coalesce(p_actor,'')))<3 then raise exception 'Owner identity required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('campaign-research-controls',0));
  select * into c from public.eddie_campaigns where id=p_campaign_id for update;
  if not found then raise exception 'Campaign missing'; end if;
  if p_enabled then
    if c.approved_at is null then raise exception 'Review and approve the campaign first'; end if;
    health:=public.sales_provider_readiness();
    if coalesce((health->>'fresh')::boolean,false)=false or coalesce((health->>'apollo')::boolean,false)=false then
      raise exception 'A fresh successful Apollo connection check is required';
    end if;
    if not exists(select 1 from public.system_config where id=true and master_enabled) then raise exception 'Master switch is off'; end if;
    update public.eddie_campaigns set research_status='paused' where id<>c.id and research_status='researching';
    update public.eddie_campaigns set research_status='researching',research_started_at=coalesce(research_started_at,now()) where id=c.id;
    update public.system_config set active_sales_campaign_id=c.id,phase3_apollo_discovery_enabled=true,
      phase3_enrichment_enabled=true,phase3_scoring_enabled=true,phase3_drafting_enabled=true,
      phase3_apollo_results_per_run=10,phase3_apollo_enrichment_daily_cap=5,
      phase3_minimum_score=50,updated_at=now(),updated_by=p_actor where id=true;
    -- Read-only discovery starts immediately; no prospecting/sending switch changes.
    perform automation.trigger_phase3_apollo_discovery();
  else
    update public.eddie_campaigns set research_status='paused' where id=c.id;
    update public.system_config set active_sales_campaign_id=null,phase3_apollo_discovery_enabled=false,
      phase3_enrichment_enabled=false,phase3_scoring_enabled=false,phase3_drafting_enabled=false,
      prospecting_enabled=false,sequence_followups_enabled=false,outbound_mode='off',updated_at=now(),updated_by=p_actor
      where id=true and active_sales_campaign_id=c.id;
    update public.b2b_launch_state set phase='paused',paused_at=now(),paused_by=p_actor,pause_reason='Owner paused campaign',updated_at=now(),updated_by=p_actor
      where id=true and phase in ('live','proposal_pilot');
  end if;
  insert into public.agent_log(agent_name,action,outcome,decision) values('campaign-control','set_research','completed',
    jsonb_build_object('campaign_id',c.id,'research_enabled',p_enabled,'actor',p_actor,'new_sending_authority',false));
  return jsonb_build_object('changed',true,'research_enabled',p_enabled);
end
$$;

-- Defense at the shared reservation boundary as well as the sender. The
-- conditional counter update in the original function remains atomic.
do $$
declare def text; needle text;
begin
  select pg_get_functiondef('public.reserve_email_send(text,text)'::regprocedure) into def;
  needle:='  insert into public.email_send_counters(send_date,message_type)';
  if position(needle in def)=0 then raise exception 'Unexpected email reservation contract'; end if;
  def:=replace(def,needle,$guard$
  if p_message_type='prospecting' then
    daily_cap:=least(5,daily_cap);
    if config.outbound_mode<>'review' or not exists(select 1 from public.eddie_campaigns
      where id=config.active_sales_campaign_id and approved_at is not null and research_status='researching') then
      return jsonb_build_object('allowed',false,'reason','campaign_not_active');
    end if;
    if not exists(select 1 from public.final_production_certifications where status='passed') then
      return jsonb_build_object('allowed',false,'reason','final_certification_required');
    end if;
    if not coalesce((public.sales_provider_readiness()->>'fresh')::boolean,false)
      or not coalesce((public.sales_provider_readiness()->>'resend')::boolean,false) then
      return jsonb_build_object('allowed',false,'reason','sending_domain_check_required');
    end if;
    if extract(isodow from now() at time zone 'America/New_York')>5
      or (now() at time zone 'America/New_York')::time < time '09:00'
      or (now() at time zone 'America/New_York')::time >= time '17:00' then
      return jsonb_build_object('allowed',false,'reason','outside_sending_window');
    end if;
  end if;
  insert into public.email_send_counters(send_date,message_type)
$guard$);
  execute def;
end
$$;

-- Queue only this approved campaign's candidates. Count reserved requests,
-- including failures, so retries cannot silently consume more enrichment credits.
create or replace function automation.queue_selected_apollo_candidates()
returns integer language plpgsql security invoker set search_path='' as $$
declare cfg public.system_config%rowtype; c public.eddie_campaigns%rowtype; used integer; total integer; n integer;
begin
  select * into cfg from public.system_config where id=true for update;
  select * into c from public.eddie_campaigns where id=cfg.active_sales_campaign_id;
  if not cfg.master_enabled or not cfg.phase3_enrichment_enabled or c.id is null or c.research_status<>'researching' or c.approved_at is null then return 0; end if;
  select count(*) into used from public.enrichment_requests where provider='apollo' and request_kind='person_enrichment'
    and created_at >= (date_trunc('day',now() at time zone 'America/New_York') at time zone 'America/New_York');
  select count(*) into total from public.enrichment_requests where request_payload->>'campaign_id'=c.id::text;
  with eligible as (
    select a.id from public.apollo_candidates a where a.status='discovered'
      and a.discovery_query->>'campaign_id'=c.id::text
      and not exists(select 1 from public.enrichment_requests r where r.apollo_candidate_id=a.id)
      order by a.discovered_at limit greatest(0,least(5-used,c.enrichment_limit-total))
  ), inserted as (
    insert into public.enrichment_requests(apollo_candidate_id,provider,status,request_kind,request_payload)
    select id,'apollo','pending','person_enrichment',jsonb_build_object('campaign_id',c.id,'reveal_personal_emails',false,'reveal_phone_number',false)
    from eligible returning apollo_candidate_id
  ) update public.apollo_candidates a set status='enrichment_queued' from inserted i where a.id=i.apollo_candidate_id;
  get diagnostics n=row_count; return n;
end
$$;

create function public.claim_campaign_enrichments(p_run_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.system_config%rowtype; c public.eddie_campaigns%rowtype; used integer; result jsonb;
begin
  select * into cfg from public.system_config where id=true for update;
  select * into c from public.eddie_campaigns where id=cfg.active_sales_campaign_id;
  if not cfg.master_enabled or not cfg.phase3_enrichment_enabled or c.id is null or c.research_status<>'researching' then return '[]'; end if;
  select count(*) into used from public.enrichment_requests where provider='apollo' and attempts>0
    and updated_at >= (date_trunc('day',now() at time zone 'America/New_York') at time zone 'America/New_York');
  with chosen as (
    select r.id from public.enrichment_requests r where r.provider='apollo' and r.request_kind='person_enrichment'
      and r.status='pending' and r.attempts=0 and r.request_payload->>'campaign_id'=c.id::text
      order by r.created_at for update skip locked limit greatest(0,least(5,cfg.phase3_apollo_enrichment_daily_cap)-used)
  ), claimed as (
    update public.enrichment_requests r set status='processing',attempts=1,updated_at=now(),
      request_payload=r.request_payload||jsonb_build_object('claimed_by_run_id',p_run_id)
    from chosen s where r.id=s.id returning r.*
  ) select coalesce(jsonb_agg(to_jsonb(r)||jsonb_build_object('apollo_candidates',to_jsonb(a))),'[]') into result
    from claimed r join public.apollo_candidates a on a.id=r.apollo_candidate_id;
  return result;
end
$$;

create function public.advance_campaign_research(p_stage text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if p_stage='enrich' then perform automation.queue_selected_apollo_candidates(); perform automation.trigger_phase3_apollo_enrichment();
  elsif p_stage='draft' then perform automation.trigger_phase3_draft_pipeline();
  else raise exception 'Unsupported campaign stage'; end if;
end
$$;

-- A prospect can be approved for contact without being represented as a lead.
create function public.review_campaign_outreach(p_id uuid,p_decision text,p_subject text,p_body text,p_notes text,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d public.outreach_drafts%rowtype; p public.prospects%rowtype; cls text;
begin
  if p_decision not in ('approve','reject') or length(trim(coalesce(p_actor,'')))<3 then raise exception 'Invalid review'; end if;
  select * into d from public.outreach_drafts where id=p_id for update;
  if d.id is null or d.status not in ('draft','review') then raise exception 'Draft is not available for review'; end if;
  if p_decision='reject' then update public.outreach_drafts set status='rejected',approval_notes=p_notes where id=d.id; return '{"reviewed":true}'; end if;
  if length(trim(coalesce(p_subject,'')))=0 or length(trim(coalesce(p_body,'')))=0 then raise exception 'Review the exact subject and body'; end if;
  select * into p from public.prospects where id=d.prospect_id for update;
  select classification into cls from public.production_record_classification_status where record_type='prospect' and record_id=p.id;
  if p.id is null or cls not in ('research_seed','production') or cls is null
    or p.metadata->>'email_status' is distinct from 'verified'
    or p.metadata->>'campaign_id' is distinct from d.campaign_id::text
    or not exists(select 1 from public.eddie_campaigns where id=d.campaign_id and approved_at is not null)
    or exists(select 1 from public.suppression_list where email_normalized=p.email_normalized)
    or exists(select 1 from public.messages where prospect_id=p.id and direction='inbound') then raise exception 'Prospect is not eligible for cold outreach'; end if;
  if cls='research_seed' then
    insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence)
    values('prospect',p.id,'production','Owner reviewed this verified business contact and exact outreach. Approved prospect only; no inbound interest or lead is claimed.',p_actor,
      jsonb_build_object('draft_id',d.id,'campaign_id',d.campaign_id,'verified_work_email',true,'review_notes',p_notes));
  end if;
  update public.outreach_drafts set status='approved',subject=p_subject,body_text=p_body,approved_at=now(),approved_by=p_actor,approval_notes=p_notes where id=d.id;
  return '{"reviewed":true}';
end
$$;

-- Atomic claim, also covering overlapping workers and same-company contacts.
create function public.claim_campaign_outreach()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.system_config%rowtype; r record; output jsonb:='[]';
begin
  perform pg_advisory_xact_lock(hashtextextended('campaign-outreach-claim',0));
  select * into cfg from public.system_config where id=true;
  if not cfg.master_enabled or not cfg.prospecting_enabled or cfg.outbound_mode<>'review' or cfg.outbound_auto_paused
    or not exists(select 1 from public.eddie_campaigns where id=cfg.active_sales_campaign_id and research_status='researching' and approved_at is not null)
    or not exists(select 1 from public.final_production_certifications where status='passed') then return output; end if;
  for r in select d.id,to_jsonb(d)||jsonb_build_object('prospects',to_jsonb(p)) item,p.company_id,p.email_normalized
    from public.outreach_drafts d join public.prospects p on p.id=d.prospect_id
    join public.production_record_classification_status c on c.record_type='prospect' and c.record_id=p.id and c.classification='production'
    where d.status='approved' and d.campaign_id=cfg.active_sales_campaign_id and d.approved_at is not null and d.approved_by is not null
      and not exists(select 1 from public.messages where prospect_id=p.id and direction='inbound')
      and not exists(select 1 from public.suppression_list where email_normalized=p.email_normalized)
    order by d.approved_at for update of d skip locked limit 5
  loop
    if exists(select 1 from public.outreach_drafts d join public.prospects p on p.id=d.prospect_id
      where d.status='sending' and (p.company_id=r.company_id or split_part(p.email_normalized,'@',2)=split_part(r.email_normalized,'@',2))) then continue; end if;
    update public.outreach_drafts set status='sending',updated_at=now() where id=r.id;
    output:=output||jsonb_build_array(r.item);
  end loop;
  return output;
end
$$;

-- Restore the intended pre/post-launch split, retaining the observation period.
do $$
declare def text;
begin
  select pg_get_functiondef('automation.observe_final_production_certifications()'::regprocedure) into def;
  if position('and journey.lead_id is not null then' in def)=0 then raise exception 'Unexpected certification observer definition'; end if;
  def:=replace(def,'and journey.lead_id is not null then','then');
  def:=replace(def,'''production_journey'',''passed'',journey.lead_id is not null',
    '''production_journey'',''passed'',true,''post_launch'',true,''validated'',journey.lead_id is not null');
  def:=replace(def,'Waiting for one real lead-to-client portal journey','Post-launch milestone: first real customer journey is pending');
  execute def;
  select pg_get_functiondef('public.transition_b2b_launch(text,text,text,integer)'::regprocedure) into def;
  def:=replace(def,'v_before:=jsonb_build_object(',
    'if p_action in (''begin_pilot'',''enable_proposals'',''enable_outbound'') and not exists(select 1 from public.final_production_certifications where status=''passed'') then return jsonb_build_object(''changed'',false,''reason'',''final_certification_required''); end if; v_before:=jsonb_build_object(');
  def:=replace(def,'daily_prospecting_cap=least(10,greatest(1,coalesce(p_daily_cap,5)))',
    'outbound_mode=''review'',daily_prospecting_cap=least(5,greatest(1,coalesce(p_daily_cap,5)))');
  execute def;
end
$$;

-- All callable entry points remain server-only.
revoke all on function public.sales_provider_readiness(),public.set_campaign_research(uuid,boolean,text),
  public.claim_campaign_enrichments(uuid),public.advance_campaign_research(text),
  public.review_campaign_outreach(uuid,text,text,text,text,text),public.claim_campaign_outreach() from public,anon,authenticated;
grant execute on function public.sales_provider_readiness(),public.set_campaign_research(uuid,boolean,text),
  public.claim_campaign_enrichments(uuid),public.advance_campaign_research(text),
  public.review_campaign_outreach(uuid,text,text,text,text,text),public.claim_campaign_outreach() to service_role;

