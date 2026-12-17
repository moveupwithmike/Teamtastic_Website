-- Minimal owned isolated database; fictional rows only, no application providers.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table public.system_config(id boolean primary key,sales_reporting_since timestamptz);
insert into public.system_config values(true,null);
create table public.funnel_events(id uuid primary key default gen_random_uuid(),session_id uuid,event_name text,landing_page text,utm_source text,utm_medium text,utm_campaign text,occurred_at timestamptz default now());
create table public.leads(id uuid primary key,prospect_id uuid,landing_page text,utm_source text,utm_medium text,utm_campaign text,created_at timestamptz default now(),context jsonb default '{}',lead_score integer default 0);
create table public.deals(id uuid primary key,prospect_id uuid,stage text,call_outcome text,call_completed_at timestamptz);
create table public.proposals(id uuid primary key default gen_random_uuid(),deal_id uuid,status text);
create table public.deal_payments(id uuid primary key default gen_random_uuid(),deal_id uuid,payment_kind text,amount numeric,paid_at timestamptz default now());
create table public.production_record_classification_status(record_type text,record_id uuid,classification text);
create table public.campaign_ad_spend(id uuid primary key default gen_random_uuid(),spend_date date default current_date,utm_source text,utm_medium text,utm_campaign text,landing_page text,spend_cents integer,currency text default 'usd');
insert into public.leads(id,prospect_id,landing_page,utm_source,utm_medium,utm_campaign,lead_score) values
('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','/game-show?utm_source=google&utm_medium=cpc&utm_campaign=qa','google','cpc','qa',75),
('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','/game-show','google','paid','qa',60),
('00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','/game-show?utm_source=google','google','paid','qa',70),
('00000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000003','/pricing?utm_source=google&plan=enterprise','google','paid','qa',10),
('00000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000004','/game-show?utm_source=qa','google','paid','qa',100),
('00000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000004','/game-show?utm_source=unclassified','google','paid','qa',100),
('00000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000005','/game-show?utm_source=google','google','paid','qa2',50);
update public.leads set context='{"synthetic_test":true}' where id='00000000-0000-4000-8000-000000000005';
update public.leads set created_at=now()+interval '1 second' where id='00000000-0000-4000-8000-000000000003';
insert into public.production_record_classification_status select 'lead',id,'production' from public.leads where id<>'00000000-0000-4000-8000-000000000006';
insert into public.deals values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','qualified','qualified',now()),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','new_lead',null,null),
('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','qualified','qualified',now());
insert into public.production_record_classification_status values('deal','20000000-0000-4000-8000-000000000001','production'),('deal','20000000-0000-4000-8000-000000000002','production');
insert into public.proposals(deal_id,status) values('20000000-0000-4000-8000-000000000001','sent');
insert into public.deal_payments(deal_id,payment_kind,amount,paid_at) values
('20000000-0000-4000-8000-000000000001','deposit',500,now()),('20000000-0000-4000-8000-000000000002','deposit',100,now()),
('20000000-0000-4000-8000-000000000001','deposit',900,now()-interval '40 days'),('20000000-0000-4000-8000-000000000003','deposit',50000,now());
insert into public.funnel_events(session_id,event_name,landing_page,utm_source,utm_medium,utm_campaign) values
('30000000-0000-4000-8000-000000000001','page_view','/game-show?utm_source=google','google','cpc','qa'),
('30000000-0000-4000-8000-000000000001','page_engaged','/game-show','google','paid','qa'),
('30000000-0000-4000-8000-000000000002','page_view','/game-show?gclid=fictional','google','paid','qa'),
('30000000-0000-4000-8000-000000000003','page_view','/pricing?plan=enterprise&utm_source=google','google','paid','qa'),
('30000000-0000-4000-8000-000000000004','page_view','/game-show?utm_source=google','google','paid','qa2');
insert into public.campaign_ad_spend(utm_source,utm_medium,utm_campaign,landing_page,spend_cents) values
('google','paid','qa','/game-show',10000),('google','paid','qa2','/game-show',2000),('google','paid','qa','/game-show?utm_source=legacy-cost',3000);
create or replace function public.normalize_campaign_value(p_kind text,p_value text)
returns text language sql immutable security invoker set search_path=''
as $$
  select case
    when nullif(trim(p_value),'') is null then case when p_kind='source' then 'direct' when p_kind='medium' then 'none' else 'unattributed' end
    when p_kind='source' and lower(trim(p_value)) in ('fb','facebook','instagram','ig','meta') then 'meta'
    when p_kind='source' and lower(trim(p_value)) in ('googleads','google_ads','adwords','google') then 'google'
    when p_kind='source' and lower(trim(p_value)) in ('linkedin.com','linked_in','linkedin') then 'linkedin'
    when p_kind='medium' and lower(trim(p_value)) in ('cpc','ppc','paid-social','paid_social','paid') then 'paid'
    when p_kind='medium' and lower(trim(p_value)) in ('email','newsletter') then 'email'
    else trim(both '-' from regexp_replace(lower(trim(p_value)),'[^a-z0-9]+','-','g'))
  end;
$$;
revoke execute on function public.normalize_campaign_value(text,text) from public,anon,authenticated;
grant execute on function public.normalize_campaign_value(text,text) to service_role;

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
revoke execute on function public.get_lead_source_roi(integer) from public,anon,authenticated;
grant execute on function public.get_lead_source_roi(integer) to service_role;
grant select on all tables in schema public to service_role;
create function public.qa_original_rows_hash() returns text language sql as $$
 select md5(jsonb_build_object('leads',(select jsonb_agg(to_jsonb(l) order by id) from public.leads l),'visits',(select jsonb_agg(to_jsonb(v) order by id) from public.funnel_events v),'costs',(select jsonb_agg(to_jsonb(c) order by id) from public.campaign_ad_spend c),'payments',(select jsonb_agg(to_jsonb(p) order by id) from public.deal_payments p))::text);
$$;
create table qa_baseline as select public.qa_original_rows_hash() rows_hash,md5(pg_get_functiondef('public.get_lead_source_roi(integer)'::regprocedure)) function_hash,(select proacl::text from pg_proc where oid='public.get_lead_source_roi(integer)'::regprocedure) function_acl;
create function public.qa_assert(name text,passed boolean) returns void language plpgsql as $$begin if passed is distinct from true then raise exception 'FAIL: %',name;end if;raise notice 'PASS: %',name;end$$;
select public.qa_assert('Baseline reproduces split query-bearing inquiries',(select (value->>'leads')::int=1 from jsonb_array_elements(public.get_lead_source_roi(30)->'campaigns') where value->>'campaign'='qa' and value->>'landing_page'='/game-show'));
