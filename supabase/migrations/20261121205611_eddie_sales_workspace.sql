-- Additive extensions to campaign packs and the protected campaign launch controls.
-- No switches, schedules, approvals, qualification rules, or payment records change.
alter table public.eddie_campaigns
  add column goal text not null default 'Qualified conversations for hosted team events',
  add column settings_version integer not null default 1,
  add column settings_updated_at timestamptz not null default now();
grant update(name,targeting,candidate_limit,enrichment_limit,goal,settings_version,settings_updated_at) on public.eddie_campaigns to service_role;

-- Evidence review is separate from prospect qualification. Seasonal timing is not intent.
alter table public.signals
  add column intent_kind text check(intent_kind in ('direct_intent','company_activity','seasonal')),
  add column event_type text check(event_type in ('offsite','onboarding','employee_appreciation','holiday','team_event')),
  add column reviewed_by text,
  add column reviewed_at timestamptz;

create table public.eddie_campaign_costs (
  id uuid primary key,
  campaign_id uuid not null references public.eddie_campaigns(id),
  category text not null check(category in ('enrichment','ai','email','other')),
  amount_cents integer not null check(amount_cents between 0 and 100000000),
  currency text not null default 'usd' check(currency='usd'),
  incurred_on date not null,
  reference text not null check(length(trim(reference)) between 3 and 300),
  recorded_by text not null,
  unique(campaign_id,category,incurred_on,reference),
  created_at timestamptz not null default now()
);
alter table public.eddie_campaign_costs enable row level security;
revoke all on public.eddie_campaign_costs from public,anon,authenticated;
grant select,insert on public.eddie_campaign_costs to service_role;
create index eddie_cost_campaign_idx on public.eddie_campaign_costs(campaign_id,incurred_on);

create function public.save_eddie_campaign_settings(p_id uuid,p_version integer,p_settings jsonb,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.eddie_campaigns%rowtype;
begin
  select * into c from public.eddie_campaigns where id=p_id for update;
  if c.id is null or c.settings_version is distinct from p_version or c.research_status<>'paused'
    or length(trim(coalesce(p_actor,'')))<3 then raise exception 'Pause research and refresh settings before editing'; end if;
  if not (p_settings ?& array['targeting','candidate_limit','enrichment_limit','name','goal'])
    or not ((p_settings->'targeting') ?& array['titles','locations','seniorities','employee_min','employee_max'])
    or jsonb_typeof(p_settings->'targeting') is distinct from 'object'
    or jsonb_typeof(p_settings->'targeting'->'titles') is distinct from 'array'
    or jsonb_array_length(p_settings->'targeting'->'titles') not between 1 and 12
    or jsonb_array_length(p_settings->'targeting'->'locations') not between 1 and 8
    or (p_settings->'targeting'->>'employee_min')::integer<1
    or (p_settings->'targeting'->>'employee_max')::integer<(p_settings->'targeting'->>'employee_min')::integer
    or (p_settings->>'candidate_limit')::integer not between 1 and 30
    or (p_settings->>'enrichment_limit')::integer not between 0 and 25
    or length(trim(p_settings->>'name')) not between 3 and 160
    or length(trim(p_settings->>'goal')) not between 3 and 500 then raise exception 'Invalid campaign settings'; end if;
  update public.eddie_campaigns set name=p_settings->>'name',goal=p_settings->>'goal',targeting=p_settings->'targeting',
    candidate_limit=(p_settings->>'candidate_limit')::integer,enrichment_limit=(p_settings->>'enrichment_limit')::integer,
    settings_version=settings_version+1,settings_updated_at=now() where id=p_id;
  insert into public.agent_log(agent_name,action,outcome,decision) values('eddie','campaign_settings','completed',
    jsonb_build_object('campaign_id',p_id,'actor',p_actor,'settings',p_settings,'sending_enabled',false));
  return jsonb_build_object('saved',true,'campaign_id',p_id);
end $$;

create function public.record_eddie_event_signal(p_id uuid,p_company_id uuid,p_kind text,p_event text,p_url text,p_evidence text,p_observed timestamptz,p_expires timestamptz,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if p_kind is null or p_event is null or p_url is null or p_evidence is null or p_observed is null or p_expires is null or p_kind not in ('direct_intent','company_activity','seasonal') or p_event not in ('offsite','onboarding','employee_appreciation','holiday','team_event')
    or p_url !~ '^https://[^/@[:space:]]+/' or length(trim(p_evidence)) not between 20 and 2000
    or p_observed>now() or p_expires<=now() or p_expires>p_observed+interval '90 days'
    or p_expires<=p_observed or length(trim(coalesce(p_actor,'')))<3 then raise exception 'Invalid evidence'; end if;
  insert into public.signals(id,company_id,signal_type,source_url,evidence,observed_at,expires_at,strength,fingerprint,intent_kind,event_type,reviewed_by,reviewed_at,raw_data)
  values(p_id,p_company_id,'event_'||p_event,p_url,p_evidence,p_observed,p_expires,
    case when p_kind='direct_intent' then 0.9 when p_kind='company_activity' then 0.6 else 0.1 end,
    'owner-event:'||p_id::text,p_kind,p_event,p_actor,now(),jsonb_build_object('provider','owner_review','company_match_reviewed',true))
  on conflict(id) do nothing;
  return jsonb_build_object('saved',true);
end $$;

-- The same guard is used by drafting, reporting, and the owner review page.
create function public.eddie_reviewed_signal(p_signal_id uuid,p_company_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.signals s where s.id=p_signal_id and s.company_id=p_company_id
    and s.reviewed_at is not null and s.reviewed_by is not null and s.intent_kind in ('direct_intent','company_activity')
    and s.source_url ~ '^https://' and s.observed_at<=now() and s.expires_at>now()
    and s.observed_at>=now()-interval '90 days')
$$;

create function public.save_eddie_personalized_draft(p_campaign_id uuid,p_prospect_id uuid,p_version integer,p_subject text,p_body text,p_signal_id uuid,p_fingerprint text,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.eddie_campaigns%rowtype; p public.prospects%rowtype; d uuid; s public.signals%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('eddie-draft:'||p_prospect_id::text,0));
  select * into c from public.eddie_campaigns where id=p_campaign_id for share;
  select * into p from public.prospects where id=p_prospect_id for update;
  if c.id is null or c.approved_at is null or c.settings_version is distinct from p_version or p.id is null
    or p.metadata->>'campaign_id' is distinct from c.id::text or p.metadata->>'email_status' is distinct from 'verified'
    or p.status in ('suppressed','not_interested','converted','disqualified')
    or exists(select 1 from public.suppression_list where email_normalized=p.email_normalized)
    or exists(select 1 from public.messages where prospect_id=p.id and direction='inbound')
    or exists(select 1 from public.bookings where prospect_id=p.id and status in ('confirmed','completed'))
    or exists(select 1 from public.outreach_drafts where prospect_id=p.id and status in ('approved','sending','sent'))
    or length(trim(p_subject)) not between 1 and 140 or length(trim(p_body)) not between 20 and 3000
    or length(trim(coalesce(p_actor,'')))<3 then raise exception 'Prospect or campaign changed; refresh before drafting'; end if;
  if p_signal_id is not null then
    if not public.eddie_reviewed_signal(p_signal_id,p.company_id) then raise exception 'Evidence is no longer usable'; end if;
    select * into s from public.signals where id=p_signal_id;
  end if;
  select id into d from public.outreach_drafts where fingerprint=p_fingerprint and campaign_id=c.id and prospect_id=p.id and status='review';
  if d is not null then return jsonb_build_object('saved',true,'draft_id',d,'replayed',true); end if;
  update public.outreach_drafts set status='rejected',approval_notes='Replaced by owner-requested evidence-grounded draft' where prospect_id=p.id and campaign_id=c.id and status in ('draft','review');
  insert into public.outreach_drafts(prospect_id,campaign_id,signal_id,subject,body_text,personalization_evidence,status,model,prompt_version,fingerprint)
  values(p.id,c.id,p_signal_id,p_subject,p_body,
    jsonb_build_array(jsonb_build_object('signal_id',p_signal_id,'source_url',s.source_url,'evidence',coalesce(s.evidence,'Role and company fit only; no buying intent claimed.'),'intent_kind',s.intent_kind,'settings_version',c.settings_version,'observed_at',s.observed_at,'expires_at',s.expires_at)),
    'review','anthropic/claude-haiku-4.5','eddie-evidence-v1',p_fingerprint)
  on conflict(fingerprint) do nothing returning id into d;
  insert into public.agent_log(agent_name,action,outcome,prospect_id,decision) values('eddie','personalized_draft','completed',p.id,
    jsonb_build_object('campaign_id',c.id,'draft_id',d,'actor',p_actor,'sent',false));
  return jsonb_build_object('saved',d is not null,'draft_id',d);
end $$;

-- One row per campaign/prospect. Existing lifecycle states remain authoritative.
create view public.eddie_campaign_pipeline with(security_invoker=true) as
select c.id campaign_id,p.id prospect_id,p.full_name,p.job_title,p.company_id,co.name company_name,p.status,p.metadata->>'email_status' email_status,
  case when p.status in ('suppressed','not_interested','disqualified') then 'Stopped'
    when exists(select 1 from public.deal_payments dp join public.deals d on d.id=dp.deal_id join public.stripe_events se on se.id=dp.stripe_event_id
      where d.prospect_id=p.id and se.livemode and se.payment_status='paid' and se.matched and se.amount_total>public.eddie_campaign_refunded_cents(se.id,se.currency) and starts_with(se.stripe_session_id,'cs_live_')) then 'Paid booking'
    when exists(select 1 from public.proposals q where q.prospect_id=p.id and q.status='sent') then 'Proposal'
    when p.status in ('interested','qualified') and exists(select 1 from public.messages m where m.prospect_id=p.id and m.direction='inbound') then 'Qualified opportunity'
    when p.last_inbound_at is not null then 'Replied'
    when p.last_outbound_at is not null then 'Contacted'
    when exists(select 1 from public.outreach_drafts d where d.prospect_id=p.id and d.campaign_id=c.id and d.status='approved') then 'Outreach approved'
    when p.metadata->>'email_status'='verified' then 'Verified contact' else 'Research' end stage,
  (select row_to_json(t) from (select title,due_at from public.tasks t where t.prospect_id=p.id and t.status in ('open','in_progress') order by due_at nulls last limit 1)t) next_action,
  (select coalesce(jsonb_agg(to_jsonb(s) order by s.observed_at desc),'[]') from public.signals s where s.company_id=p.company_id and s.expires_at>now()) signals,
  (select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'status',d.status,'created_at',d.created_at,'subject',d.subject,'body_text',d.body_text,'personalization_evidence',d.personalization_evidence) order by d.created_at desc),'[]') from public.outreach_drafts d where d.prospect_id=p.id and d.campaign_id=c.id) drafts,
  (select coalesce(max(s.strength),0) from public.signals s where s.company_id=p.company_id and public.eddie_reviewed_signal(s.id,p.company_id)) event_priority,
  p.created_at,p.last_inbound_at,p.last_outbound_at
from public.eddie_campaigns c join public.prospects p on p.metadata->>'campaign_id'=c.id::text
left join public.companies co on co.id=p.company_id;
revoke all on public.eddie_campaign_pipeline from public,anon,authenticated;
grant select on public.eddie_campaign_pipeline to service_role;

create index if not exists prospects_sales_campaign_idx on public.prospects((metadata->>'campaign_id'));
create index if not exists candidates_sales_campaign_idx on public.apollo_candidates((discovery_query->>'campaign_id'));
create index if not exists enrichment_sales_campaign_idx on public.enrichment_requests((request_payload->>'campaign_id'));

create function public.get_eddie_sales_workspace(p_campaign_id uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
with campaigns as (
  select c.* from public.eddie_campaigns c where p_campaign_id is null or c.id=p_campaign_id order by c.created_at desc limit 30
), attributed_leads as (
  select l.id,l.prospect_id,l.created_at,coalesce(nullif(l.utm_campaign,''),'eddie_'||(p.metadata->>'campaign_id')) campaign_key
  from public.leads l left join public.prospects p on p.id=l.prospect_id
  where coalesce(l.context->>'synthetic_test','false')<>'true'
    and exists(select 1 from public.production_record_classification_status cl where cl.record_type='lead' and cl.record_id=l.id and cl.classification='production')
), payments as (
  select s.id,coalesce(s.lead_id,pr.lead_id) lead_id,s.currency,greatest(0,s.amount_total-public.eddie_campaign_refunded_cents(s.id,s.currency)) net_cents
  from public.stripe_events s left join public.payment_requests pr on pr.id=s.payment_request_id where s.payment_status='paid' and s.matched and s.livemode
    and s.product_key='hosted_event_deposit' and starts_with(s.stripe_session_id,'cs_live_')
), summaries as (
  select c.id,c.name,c.offer,c.goal,c.research_status,c.targeting,c.candidate_limit,c.enrichment_limit,c.settings_version,c.approved_at,
    (select count(*) from public.apollo_candidates a where a.discovery_query->>'campaign_id'=c.id::text) research_candidates,
    (select count(*) from public.enrichment_requests r where r.request_payload->>'campaign_id'=c.id::text and r.attempts>0) enrichment_attempts,
    (select count(*) from public.eddie_campaign_pipeline p where p.campaign_id=c.id) contacts,
    (select count(*) from public.eddie_campaign_pipeline p where p.campaign_id=c.id and p.last_inbound_at is not null) replies,
    (select count(*) from public.eddie_campaign_pipeline p where p.campaign_id=c.id and p.stage in ('Qualified opportunity','Proposal','Paid booking')) qualified_opportunities,
    (select count(*) from attributed_leads l where l.campaign_key='eddie_'||c.id::text) inquiries,
    (select count(distinct b.id) from public.bookings b join attributed_leads l on l.id=b.lead_id where l.campaign_key='eddie_'||c.id::text and b.status in ('confirmed','completed') and coalesce(b.context->>'synthetic_test','false')<>'true') meetings,
    (select count(distinct l.id) from attributed_leads l join payments p on p.lead_id=l.id and p.net_cents>0 where l.campaign_key='eddie_'||c.id::text) paid_bookings,
    (select coalesce(sum(p.net_cents),0) from attributed_leads l join payments p on p.lead_id=l.id and p.currency='usd' where l.campaign_key='eddie_'||c.id::text) net_revenue_cents,
    (select coalesce(sum(k.amount_cents),0) from public.eddie_campaign_costs k where k.campaign_id=c.id) recorded_cost_cents,
    exists(select 1 from public.eddie_campaign_costs k where k.campaign_id=c.id) has_recorded_costs
  from campaigns c
)
select jsonb_build_object('campaigns',coalesce((select jsonb_agg(to_jsonb(s)) from summaries s),'[]'),
  'pipeline',coalesce((select jsonb_agg(to_jsonb(p)) from (select * from public.eddie_campaign_pipeline where campaign_id in(select id from campaigns) order by event_priority desc,created_at desc limit 100)p),'[]'),
  'costs',coalesce((select jsonb_agg(to_jsonb(k)) from (select * from public.eddie_campaign_costs where campaign_id in(select id from campaigns) order by created_at desc limit 50)k),'[]'),
  'attribution','First tracked inquiry campaign; prospect campaign is used only when no tracked campaign exists. USD net collected payments, after recorded refunds. Costs are recorded actuals, not estimates; missing costs are unknown. Research and approved contacts are not inbound leads.',
  'pipeline_limit',100)
$$;

revoke all on function public.save_eddie_campaign_settings(uuid,integer,jsonb,text),public.record_eddie_event_signal(uuid,uuid,text,text,text,text,timestamptz,timestamptz,text),
  public.eddie_reviewed_signal(uuid,uuid),public.save_eddie_personalized_draft(uuid,uuid,integer,text,text,uuid,text,text),public.get_eddie_sales_workspace(uuid) from public,anon,authenticated;
grant execute on function public.save_eddie_campaign_settings(uuid,integer,jsonb,text),public.record_eddie_event_signal(uuid,uuid,text,text,text,text,timestamptz,timestamptz,text),
  public.eddie_reviewed_signal(uuid,uuid),public.save_eddie_personalized_draft(uuid,uuid,integer,text,text,uuid,text,text),public.get_eddie_sales_workspace(uuid) to service_role;

-- Preserve every existing action type while admitting the new signed actions.
do $$ declare def text; begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conrelid='public.eddie_action_receipts'::regclass and conname='eddie_action_receipts_action_type_check';
  alter table public.eddie_action_receipts drop constraint eddie_action_receipts_action_type_check;
  execute 'alter table public.eddie_action_receipts add constraint eddie_action_receipts_action_type_check check (action_type in (''create_sales_campaign'',''configure_sales_campaign'',''start_sales_campaign_research'',''pause_sales_campaign_research'',''draft_campaign_outreach'') or '||substring(def from 8 for length(def)-8)||')';
end $$;

-- Re-check evidence and exclusions at approval and sending, not just generation.
create function automation.guard_eddie_evidence_draft() returns trigger
language plpgsql security invoker set search_path='' as $$
declare c public.eddie_campaigns%rowtype; p public.prospects%rowtype; domain text;
begin
  if new.campaign_id is null or new.status not in ('approved','sending') then return new; end if;
  select * into c from public.eddie_campaigns where id=new.campaign_id;
  select * into p from public.prospects where id=new.prospect_id;
  domain:=split_part(p.email_normalized,'@',2);
  if exists(select 1 from jsonb_array_elements_text(coalesce(c.targeting->'excluded_domains','[]')) x where domain=x or right(domain,length(x)+1)='.'||x) then
    raise exception 'Company is excluded by campaign settings';
  end if;
  if new.prompt_version='eddie-evidence-v1' then
    if (new.personalization_evidence->0->>'settings_version')::integer is distinct from c.settings_version
      or (new.signal_id is not null and not public.eddie_reviewed_signal(new.signal_id,p.company_id)) then
      raise exception 'Campaign settings or reviewed evidence changed; draft again';
    end if;
  end if;
  return new;
end $$;
revoke all on function automation.guard_eddie_evidence_draft() from public,anon,authenticated;
grant execute on function automation.guard_eddie_evidence_draft() to service_role;
create trigger eddie_evidence_draft_guard before insert or update of status,body_text,subject on public.outreach_drafts
for each row execute function automation.guard_eddie_evidence_draft();
