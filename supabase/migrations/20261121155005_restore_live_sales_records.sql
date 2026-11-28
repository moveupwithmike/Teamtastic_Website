-- Restore the schema already consumed by the Office live-record filter.
-- A missing baseline remains unset so existing customer inquiries stay visible.
alter table public.system_config add column if not exists sales_reporting_since timestamptz;
alter table public.prospects add column if not exists audience_type text not null default 'corporate';
alter table public.prospects add constraint prospects_audience_type_check
  check(audience_type in ('corporate','family','friends','other_private_event','mixed'));

create table public.production_record_classifications (
  id uuid primary key default gen_random_uuid(),
  record_type text not null check(record_type in ('lead','prospect','booking','deal','task','client')),
  record_id uuid not null,
  classification text not null check(classification in ('production','test_qa','certification','research_seed','unresolved')),
  reason text not null,
  actor text not null,
  evidence jsonb not null default '{}'::jsonb,
  correlation_id text unique,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.production_record_classifications enable row level security;
revoke all on public.production_record_classifications from public,anon,authenticated;
grant select,insert on public.production_record_classifications to service_role;
create index production_record_classifications_latest_idx
  on public.production_record_classifications(record_type,record_id,created_at desc,id desc);

create function automation.keep_classification_history()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  raise exception 'Classification history is append-only';
end
$$;
revoke all on function automation.keep_classification_history() from public,anon,authenticated;
create trigger production_record_classifications_immutable
  before update or delete on public.production_record_classifications
  for each row execute function automation.keep_classification_history();

create view public.latest_production_record_classifications with (security_invoker=true) as
select distinct on(record_type,record_id) record_type,record_id,classification,reason,actor,evidence,created_at as classified_at
from public.production_record_classifications
order by record_type,record_id,created_at desc,id desc;
revoke all on public.latest_production_record_classifications from public,anon,authenticated;
grant select on public.latest_production_record_classifications to service_role;

-- These exact inquiry IDs are the operator's three Nov 15 scheduler tests.
insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence,correlation_id)
select 'lead',id,'test_qa','Known holiday-campaign scheduler verification from the owner session.',
  'Eddy maintenance',jsonb_build_object('verification_date','2026-11-15'),'scheduler-test-lead:'||id
from public.leads where id in (
  '6358291c-e5e5-4dab-bf39-28735c87bb5d',
  'cb2573b5-3c13-45c1-9912-bcbb60c79e68',
  'ed448285-b79c-4a7e-8e4a-7cdd1d0e283d'
);
update public.leads set context=coalesce(context,'{}'::jsonb)||'{"synthetic_test":true}'::jsonb
where id in ('6358291c-e5e5-4dab-bf39-28735c87bb5d','cb2573b5-3c13-45c1-9912-bcbb60c79e68','ed448285-b79c-4a7e-8e4a-7cdd1d0e283d');
update public.bookings b set context=coalesce(b.context,'{}'::jsonb)||'{"synthetic_test":true}'::jsonb
where b.lead_id in ('6358291c-e5e5-4dab-bf39-28735c87bb5d','cb2573b5-3c13-45c1-9912-bcbb60c79e68','ed448285-b79c-4a7e-8e4a-7cdd1d0e283d');

create or replace view public.production_record_classification_status with (security_invoker=true) as
with lead_status as (
  select 'lead'::text record_type,l.id record_id,
    case when l.context->>'synthetic_test'='true' then 'test_qa'
      when nullif(l.context->>'certification_id','') is not null or nullif(l.context->>'certification_run_id','') is not null then 'certification'
      else coalesce(c.classification,'production') end classification,
    case when l.context->>'synthetic_test'='true' then 'synthetic_marker'
      when c.record_id is not null then 'explicit' else 'inbound_submission' end classification_source,
    c.classified_at
  from public.leads l left join public.latest_production_record_classifications c
    on c.record_type='lead' and c.record_id=l.id
), prospect_lineage as (
  select l.prospect_id,s.classification from public.leads l join lead_status s on s.record_id=l.id where l.prospect_id is not null
  union
  select b.prospect_id,s.classification from public.bookings b join lead_status s on s.record_id=b.lead_id where b.prospect_id is not null
  union
  select b.prospect_id,case when b.context->>'synthetic_test'='true' then 'test_qa' else coalesce(c.classification,'production') end
  from public.bookings b left join public.latest_production_record_classifications c on c.record_type='booking' and c.record_id=b.id
  where b.lead_id is null and b.prospect_id is not null and b.source='book_page'
    and b.confirmed_at is not null and b.google_event_id is not null
), prospect_rollup as (
  select prospect_id,count(distinct classification) classes,min(classification) only_class
  from prospect_lineage group by prospect_id
), prospect_status as (
  select 'prospect'::text record_type,p.id record_id,
    case when p.metadata->>'synthetic_test'='true' then 'test_qa'
      when c.record_id is not null then c.classification
      when r.classes=1 then r.only_class
      when r.classes>1 then 'unresolved'
      when p.source in ('apollo','research','apify') then 'research_seed'
      else 'unresolved' end classification,
    case when c.record_id is not null then 'explicit' else 'inquiry_lineage' end classification_source,c.classified_at
  from public.prospects p left join prospect_rollup r on r.prospect_id=p.id
  left join public.latest_production_record_classifications c on c.record_type='prospect' and c.record_id=p.id
), booking_status as (
  select 'booking'::text record_type,b.id record_id,
    case when b.context->>'synthetic_test'='true' then 'test_qa'
      when l.classification is not null and l.classification<>'production' then l.classification
      when p.classification is not null and p.classification<>'production' then p.classification
      else coalesce(c.classification,l.classification,p.classification,'unresolved') end classification,
    case when c.record_id is not null then 'explicit' else 'inquiry_lineage' end classification_source,c.classified_at
  from public.bookings b left join lead_status l on l.record_id=b.lead_id
  left join prospect_status p on p.record_id=b.prospect_id
  left join public.latest_production_record_classifications c on c.record_type='booking' and c.record_id=b.id
), dependent_status as (
  select 'deal'::text record_type,d.id record_id,
    case when b.classification is not null and b.classification<>'production' then b.classification
      when p.classification is not null and p.classification<>'production' then p.classification
      else coalesce(c.classification,p.classification,'unresolved') end classification,
    case when c.record_id is not null then 'explicit' else 'prospect_lineage' end classification_source,c.classified_at
  from public.deals d left join prospect_status p on p.record_id=d.prospect_id
  left join booking_status b on d.stage_source='booking_confirmed' and b.record_id::text=d.stage_source_id
  left join public.latest_production_record_classifications c on c.record_type='deal' and c.record_id=d.id
  union all
  select 'task',t.id,
    case when p.classification is not null and p.classification<>'production' then p.classification
      else coalesce(c.classification,p.classification,case when t.prospect_id is null then 'production' else 'unresolved' end) end,
    case when c.record_id is not null then 'explicit' else 'prospect_lineage' end,c.classified_at
  from public.tasks t left join prospect_status p on p.record_id=t.prospect_id
  left join public.latest_production_record_classifications c on c.record_type='task' and c.record_id=t.id
  union all
  select 'client',cl.id,
    case when p.classification is not null and p.classification<>'production' then p.classification
      else coalesce(c.classification,p.classification,'unresolved') end,
    case when c.record_id is not null then 'explicit' else 'prospect_lineage' end,c.classified_at
  from public.clients cl left join prospect_status p on p.record_id=cl.primary_prospect_id
  left join public.latest_production_record_classifications c on c.record_type='client' and c.record_id=cl.id
)
select * from lead_status union all select * from prospect_status
union all select * from booking_status union all select * from dependent_status;
revoke all on public.production_record_classification_status from public,anon,authenticated;
grant select on public.production_record_classification_status to service_role;

-- Recover the same CRM links the inbound worker has been unable to save.
insert into public.prospects(full_name,email,phone,source,status,audience_type,last_inbound_at,metadata)
select distinct on(lower(trim(l.email))) l.name,lower(trim(l.email)),l.phone,'inbound','new',
  coalesce(l.audience_type,'corporate'),l.created_at,jsonb_build_object('first_lead_source',l.lead_source)
from public.leads l join public.production_record_classification_status s on s.record_type='lead' and s.record_id=l.id and s.classification='production'
where l.prospect_id is null
order by lower(trim(l.email)),l.created_at
on conflict(email_normalized) where email_normalized is not null do nothing;
update public.leads l set prospect_id=p.id from public.prospects p
where l.prospect_id is null and p.email_normalized=lower(trim(l.email));
update public.prospects p set audience_type=x.audience
from (
  select prospect_id,case when count(distinct audience_type)>1 then 'mixed' else max(audience_type) end audience
  from public.leads where prospect_id is not null group by prospect_id
) x where p.id=x.prospect_id and x.audience is not null;
insert into public.tasks(prospect_id,title,description,priority,due_at,source,fingerprint)
select l.prospect_id,'Review inbound lead: '||l.name,'Source: '||l.lead_source||'. Company: '||coalesce(l.company,'Not provided')||'.',
  'high',l.created_at+interval '15 minutes','inbound_lead:'||l.id,'inbound-lead-review:'||l.id
from public.leads l join public.production_record_classification_status s on s.record_type='lead' and s.record_id=l.id and s.classification='production'
where l.prospect_id is not null and not exists(select 1 from public.tasks t where t.source='inbound_lead:'||l.id)
on conflict(fingerprint) where fingerprint is not null do nothing;

-- Reuse the existing classification-aware ROI query without resetting its baseline.
create or replace function public.get_lead_source_roi(p_days integer default 30)
returns jsonb language sql stable security invoker set search_path=''
as $$
with bounds as (
  select greatest(
    now()-make_interval(days=>least(greatest(p_days,1),365)),
    coalesce((select sales_reporting_since from public.system_config where id=true), '-infinity'::timestamptz)
  ) since
), visits as (
  select public.normalize_campaign_value('source',utm_source) source,
    public.normalize_campaign_value('medium',utm_medium) medium,
    public.normalize_campaign_value('campaign',utm_campaign) campaign,
    coalesce(nullif(landing_page,''),'Direct / unknown') landing_page,
    count(distinct session_id)::int visitors,
    count(distinct session_id) filter(where event_name='page_engaged')::int engaged_visitors
  from public.funnel_events,bounds where occurred_at>=since
  group by 1,2,3,4
), lead_rows as (
  select l.*,public.normalize_campaign_value('source',l.utm_source) source,
    public.normalize_campaign_value('medium',l.utm_medium) medium,
    public.normalize_campaign_value('campaign',l.utm_campaign) campaign,
    coalesce(nullif(l.landing_page,''),'Direct / unknown') attributed_page,
    row_number() over(partition by l.prospect_id order by l.created_at,l.id) prospect_rank
  from public.leads l
  join public.production_record_classification_status ls
    on ls.record_type='lead' and ls.record_id=l.id and ls.classification='production'
  cross join bounds
  where l.created_at>=since and coalesce((l.context->>'synthetic_test')::boolean,false)=false
), deal_signals as (
  select d.prospect_id,bool_or(d.stage<>'new_lead' or d.call_outcome='qualified') qualified,
    count(*)::int deals,count(*) filter(where d.call_completed_at is not null)::int discovery_calls
  from public.deals d
  join public.production_record_classification_status ds
    on ds.record_type='deal' and ds.record_id=d.id and ds.classification='production'
  where d.prospect_id is not null group by d.prospect_id
), proposal_signals as (
  select d.prospect_id,count(p.id)::int proposals,
    count(p.id) filter(where p.status in ('sent','approved'))::int proposals_sent
  from public.proposals p
  join public.deals d on d.id=p.deal_id
  join public.production_record_classification_status ds
    on ds.record_type='deal' and ds.record_id=d.id and ds.classification='production'
  group by d.prospect_id
), payment_signals as (
  select d.prospect_id,count(dp.id) filter(where dp.payment_kind='deposit')::int deposits,
    coalesce(sum(dp.amount),0)::numeric revenue
  from public.deal_payments dp
  join public.deals d on d.id=dp.deal_id
  join public.production_record_classification_status ds
    on ds.record_type='deal' and ds.record_id=d.id and ds.classification='production'
  cross join bounds
  where dp.paid_at>=bounds.since
  group by d.prospect_id
), prospect_signals as (
  select d.prospect_id,d.qualified,d.deals,d.discovery_calls,
    coalesce(p.proposals,0) proposals,coalesce(p.proposals_sent,0) proposals_sent,
    coalesce(pay.deposits,0) deposits,coalesce(pay.revenue,0) revenue
  from deal_signals d left join proposal_signals p using(prospect_id) left join payment_signals pay using(prospect_id)
), leads as (
  select source,medium,campaign,attributed_page landing_page,
    count(*)::int leads,
    count(*) filter(where coalesce(lead_score,0)>=60 or coalesce(ps.qualified,false))::int qualified_leads,
    coalesce(sum(case when prospect_rank=1 then ps.deals else 0 end),0)::int deals,
    coalesce(sum(case when prospect_rank=1 then ps.discovery_calls else 0 end),0)::int discovery_calls,
    coalesce(sum(case when prospect_rank=1 then ps.proposals else 0 end),0)::int proposals,
    coalesce(sum(case when prospect_rank=1 then ps.proposals_sent else 0 end),0)::int proposals_sent,
    coalesce(sum(case when prospect_rank=1 then ps.deposits else 0 end),0)::int deposits,
    coalesce(sum(case when prospect_rank=1 then ps.revenue else 0 end),0)::numeric revenue
  from lead_rows l left join prospect_signals ps on ps.prospect_id=l.prospect_id
  group by 1,2,3,4
), costs as (
  select public.normalize_campaign_value('source',utm_source) source,
    public.normalize_campaign_value('medium',utm_medium) medium,
    public.normalize_campaign_value('campaign',utm_campaign) campaign,
    landing_page,coalesce(sum(spend_cents),0)::bigint spend_cents
  from public.campaign_ad_spend,bounds where spend_date>=since::date group by 1,2,3,4
), keys as (
  select source,medium,campaign,landing_page from visits union select source,medium,campaign,landing_page from leads
  union select source,medium,campaign,landing_page from costs
), rows as (
  select k.*,coalesce(v.visitors,0) visitors,coalesce(v.engaged_visitors,0) engaged_visitors,
    coalesce(l.leads,0) leads,coalesce(l.qualified_leads,0) qualified_leads,coalesce(l.deals,0) deals,
    coalesce(l.discovery_calls,0) discovery_calls,coalesce(l.proposals,0) proposals,coalesce(l.proposals_sent,0) proposals_sent,
    coalesce(l.deposits,0) deposits,coalesce(l.revenue,0) revenue,coalesce(c.spend_cents,0) spend_cents
  from keys k left join visits v using(source,medium,campaign,landing_page)
  left join leads l using(source,medium,campaign,landing_page) left join costs c using(source,medium,campaign,landing_page)
), metrics as (
  select *,round(leads::numeric/nullif(visitors,0),4) visitor_to_lead_rate,
    round(qualified_leads::numeric/nullif(leads,0),4) qualification_rate,
    round(discovery_calls::numeric/nullif(leads,0),4) call_rate,
    round(proposals_sent::numeric/nullif(leads,0),4) proposal_rate,
    round(deposits::numeric/nullif(leads,0),4) deposit_rate,
    case when spend_cents>0 then round(spend_cents::numeric/100/nullif(leads,0),2) end cost_per_lead,
    case when spend_cents>0 then round(spend_cents::numeric/100/nullif(qualified_leads,0),2) end cost_per_qualified_lead,
    case when spend_cents>0 then round(revenue/(spend_cents::numeric/100),2) end roas,
    (visitors>=10 and qualified_leads=0) traffic_without_qualified_leads
  from rows
), totals as (
  select coalesce(sum(visitors),0)::int visitors,coalesce(sum(leads),0)::int leads,
    coalesce(sum(qualified_leads),0)::int qualified_leads,coalesce(sum(discovery_calls),0)::int discovery_calls,
    coalesce(sum(proposals_sent),0)::int proposals_sent,coalesce(sum(deposits),0)::int deposits,
    coalesce(sum(revenue),0)::numeric revenue,coalesce(sum(spend_cents),0)::bigint spend_cents,
    count(*) filter(where traffic_without_qualified_leads)::int waste_flags from metrics
)
select jsonb_build_object('days',least(greatest(p_days,1),365),'generated_at',now(),
  'reporting_since',(select since from bounds),
  'summary',(select to_jsonb(t)||jsonb_build_object('roas',case when spend_cents>0 then round(revenue/(spend_cents::numeric/100),2) end) from totals t),
  'campaigns',coalesce((select jsonb_agg(to_jsonb(m) order by m.revenue desc,m.qualified_leads desc,m.leads desc,m.visitors desc) from metrics m),'[]'::jsonb));
$$;

create function public.get_live_sales_totals()
returns jsonb language sql stable security invoker set search_path='' as $$
with baseline as (
  select coalesce(sales_reporting_since,'-infinity'::timestamptz) since from public.system_config where id=true
), live_leads as (
  select l.* from public.leads l join public.production_record_classification_status s
    on s.record_type='lead' and s.record_id=l.id and s.classification='production'
  cross join baseline b where l.created_at>=greatest(now()-interval '30 days',b.since)
), live_bookings as (
  select bk.* from public.bookings bk join public.production_record_classification_status s
    on s.record_type='booking' and s.record_id=bk.id and s.classification='production'
  cross join baseline b where bk.created_at>=greatest(now()-interval '30 days',b.since) and bk.status in ('confirmed','completed')
)
select jsonb_build_object(
  'leads_30d',(select count(*) from live_leads),
  'corporate_leads_7d',(select count(*) from live_leads where audience_type='corporate' and created_at>=now()-interval '7 days'),
  'private_leads_7d',(select count(*) from live_leads where audience_type in ('family','friends','other_private_event') and created_at>=now()-interval '7 days'),
  'bookings_30d',(select count(*) from live_bookings)
)
$$;
revoke all on function public.get_live_sales_totals() from public,anon,authenticated;
grant execute on function public.get_live_sales_totals() to service_role;
