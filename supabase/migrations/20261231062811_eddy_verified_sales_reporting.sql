-- Read-only office reporting. Only the server may query these projections.
-- Do not change source statuses, send permissions, incident processing or the archive.
set local lock_timeout = '3s';

create view public.eddy_sales_records with (security_invoker=true) as
select s.record_type, s.record_id, s.classified_at,
       coalesce(c.sales_reporting_since, '-infinity'::timestamptz) as since
from public.production_record_classification_status s
cross join public.system_config c
where c.id and s.classification='production';

create view public.eddy_sales_prospects with (security_invoker=true) as
select p.* from public.prospects p
join public.eddy_sales_records r on r.record_type='prospect' and r.record_id=p.id
where p.status <> 'previous_inquiry'
  and (p.created_at>=r.since or r.classified_at>=r.since);

-- A form can default to production even when its owner is a known test account.
create view public.eddy_sales_leads with (security_invoker=true) as
select l.* from public.leads l
join public.eddy_sales_records r on r.record_type='lead' and r.record_id=l.id
join public.eddy_sales_prospects p on p.id=l.prospect_id
where l.status is distinct from 'previous_inquiry'
  and (l.context->>'synthetic_test') is distinct from 'true'
  and (l.created_at>=r.since or r.classified_at>=r.since);

create view public.eddy_sales_bookings with (security_invoker=true) as
select b.* from public.bookings b
join public.eddy_sales_records r on r.record_type='booking' and r.record_id=b.id
join public.eddy_sales_prospects p on p.id=b.prospect_id
where (b.created_at>=r.since or r.classified_at>=r.since)
  and (b.lead_id is null or exists (
    select 1 from public.eddy_sales_leads l where l.id=b.lead_id and l.prospect_id=b.prospect_id
  ));

create view public.eddy_sales_deals with (security_invoker=true) as
select d.* from public.deals d
join public.eddy_sales_records r on r.record_type='deal' and r.record_id=d.id
join public.eddy_sales_prospects p on p.id=d.prospect_id
where d.outcome <> 'previous_inquiry' and d.stage <> 'previous_inquiry'
  and (d.created_at>=r.since or r.classified_at>=r.since)
  and (d.client_id is null or exists (
    select 1 from public.eddy_sales_records c where c.record_type='client' and c.record_id=d.client_id
  ))
  and (d.primary_booking_id is null or exists (
    select 1 from public.eddy_sales_bookings b where b.id=d.primary_booking_id and b.prospect_id=d.prospect_id
  ));

create view public.eddy_sales_tasks with (security_invoker=true) as
select t.*,
  case when t.source='inbound_reply' or t.source like 'inbound_lead:%' then 0
       when t.source in ('payment_reconciliation','payment_refund_review','phase4_paid_conversion') then 1
       when t.priority='urgent' then 2 else 3 end as sales_rank
from public.tasks t
join public.eddy_sales_records r on r.record_type='task' and r.record_id=t.id
where (t.created_at>=r.since or r.classified_at>=r.since)
  and coalesce(t.source,'') not in ('production_incident','launch_watchlist')
  and (t.prospect_id is null or exists (select 1 from public.eddy_sales_prospects p where p.id=t.prospect_id))
  and (t.client_id is null or exists (select 1 from public.eddy_sales_records c where c.record_type='client' and c.record_id=t.client_id))
  and (coalesce(t.source,'') not like 'inbound_lead:%' or exists (
    select 1 from public.eddy_sales_leads l where l.prospect_id=t.prospect_id and t.source='inbound_lead:'||l.id::text
  ));

create view public.eddy_sales_messages with (security_invoker=true) as
select m.* from public.messages m join public.eddy_sales_prospects p on p.id=m.prospect_id
join public.system_config c on c.id
where c.sales_reporting_since is null or m.created_at>=c.sales_reporting_since;

-- Deduplicate gateway events by payment intent, falling back to a unique checkout.
create view public.eddy_sales_payments with (security_invoker=true) as
select distinct on (coalesce(nullif(s.stripe_payment_intent_id,''),nullif(s.stripe_session_id,''),s.id::text))
  dp.id, dp.deal_id, dp.amount, dp.currency, dp.payment_kind, dp.paid_at,
  d.prospect_id, s.lead_id, s.submission_id
from public.deal_payments dp
join public.eddy_sales_deals d on d.id=dp.deal_id
join public.stripe_events s on s.id=dp.stripe_event_id
join public.system_config c on c.id
where s.livemode is true and s.payment_status='paid' and dp.amount>0 and dp.paid_at<=now()
  and (c.sales_reporting_since is null or dp.paid_at>=c.sales_reporting_since)
  and ((s.lead_id is null and s.submission_id is null) or exists (
    select 1 from public.eddy_sales_leads l where l.prospect_id=d.prospect_id
      and (s.lead_id is null or l.id=s.lead_id)
      and (s.submission_id is null or l.submission_id=s.submission_id)
  ))
order by coalesce(nullif(s.stripe_payment_intent_id,''),nullif(s.stripe_session_id,''),s.id::text),dp.paid_at,dp.id;

-- Separate, non-sales directory for explicit staff review only.
create view public.eddy_review_directory with (security_invoker=true) as
select p.*,r.classification review_classification from public.prospects p
join public.production_record_classification_status r on r.record_type='prospect' and r.record_id=p.id
where p.status <> 'previous_inquiry' and r.classification in ('research_seed','test_qa','certification');

create view public.eddy_sales_history with (security_invoker=true) as
select h.* from public.lead_score_history h join public.eddy_sales_leads l on l.id=h.lead_id;

create view public.eddy_sales_proposals with (security_invoker=true) as
select p.* from public.proposals p join public.eddy_sales_deals d
on d.id=p.deal_id and d.prospect_id=p.prospect_id;

create view public.eddy_sales_outreach_drafts with (security_invoker=true) as
select a.* from public.outreach_drafts a join public.eddy_sales_prospects p on p.id=a.prospect_id
join public.system_config c on c.id
where c.sales_reporting_since is null or a.created_at>=c.sales_reporting_since;

create view public.eddy_sales_response_drafts with (security_invoker=true) as
select a.* from public.sales_response_drafts a join public.system_config c on c.id
where (c.sales_reporting_since is null or a.created_at>=c.sales_reporting_since)
  and (a.lead_id is not null or a.prospect_id is not null)
  and (a.deal_id is null or exists (select 1 from public.eddy_sales_deals d where d.id=a.deal_id
    and d.prospect_id=coalesce(a.prospect_id,(select l.prospect_id from public.eddy_sales_leads l where l.id=a.lead_id))))
  and (a.lead_id is null or exists (select 1 from public.eddy_sales_leads l
    where l.id=a.lead_id and (a.prospect_id is null or a.prospect_id=l.prospect_id)))
  and (a.prospect_id is null or exists (select 1 from public.eddy_sales_prospects p where p.id=a.prospect_id));

revoke all on public.eddy_sales_records,public.eddy_sales_prospects,public.eddy_sales_leads,
  public.eddy_sales_bookings,public.eddy_sales_deals,public.eddy_sales_tasks,
  public.eddy_review_directory,public.eddy_sales_history,public.eddy_sales_proposals,
  public.eddy_sales_outreach_drafts,public.eddy_sales_response_drafts,public.eddy_sales_messages,public.eddy_sales_payments from public,anon,authenticated,service_role;
grant select on public.eddy_sales_records,public.eddy_sales_prospects,public.eddy_sales_leads,
  public.eddy_sales_bookings,public.eddy_sales_deals,public.eddy_sales_tasks,
  public.eddy_review_directory,public.eddy_sales_history,public.eddy_sales_proposals,
  public.eddy_sales_outreach_drafts,public.eddy_sales_response_drafts,public.eddy_sales_messages,public.eddy_sales_payments to service_role;

create or replace function public.get_daily_action_queue()
returns jsonb language sql stable security invoker set search_path='' as $$
with actions as (
  select 'task'::text kind,t.id,t.prospect_id,t.title,t.description,t.priority,t.due_at,t.source,t.sales_rank rank
  from public.eddy_sales_tasks t where t.status in ('open','in_progress')
  union all
  select 'deal',d.id,d.prospect_id,coalesce(d.next_action,d.title),'Sales stage: '||d.stage,'high',
    d.next_action_due_at,'deal_next_action',2
  from public.eddy_sales_deals d where d.outcome='open' and d.next_action is not null
), page as (
  select *,count(*) over() total_count from actions order by rank,due_at nulls last,id limit 100
)
select coalesce(jsonb_agg(to_jsonb(page) order by rank,due_at nulls last,id),'[]'::jsonb) from page;
$$;

create or replace function public.get_live_sales_totals()
returns jsonb language sql stable security invoker set search_path='' as $$
with leads as (select * from public.eddy_sales_leads where created_at>=now()-interval '30 days'),
payments as (select * from public.eddy_sales_payments where paid_at>=now()-interval '30 days')
select jsonb_build_object(
 'leads_30d',count(*), 'people_30d',count(distinct prospect_id),
 'corporate_leads_7d',count(*) filter(where audience_type='corporate' and created_at>=now()-interval '7 days'),
 'private_leads_7d',count(*) filter(where audience_type in ('family','friends','other_private_event') and created_at>=now()-interval '7 days'),
 'bookings_30d',(select count(*) from public.eddy_sales_bookings where created_at>=now()-interval '30 days' and status in ('confirmed','completed')),
 'deposits_30d',(select count(*) from payments where payment_kind='deposit'),
 'revenue_30d',(select coalesce(sum(amount),0) from payments)
) from leads;
$$;

-- Attribute a conversion to a single form. Prefer explicit payment linkage,
-- then the most recent form at the time of the deal. Never infer a sale from a stage.
create or replace function public.get_lead_score_performance(p_days integer default 180)
returns jsonb language sql stable security invoker set search_path='' as $$
with scored as (
  select id,prospect_id,submission_id,created_at,
    case when lead_score>=70 then 'high' when lead_score>=40 then 'medium' else 'low' end band
  from public.eddy_sales_leads
  where created_at>=now()-make_interval(days=>least(greatest(p_days,1),730)) and lead_score is not null
), converted as (
  select distinct attributed.id from public.eddy_sales_deals d
  left join lateral (
    select p.* from public.eddy_sales_payments p where p.deal_id=d.id
    order by (p.lead_id is not null or p.submission_id is not null) desc,p.paid_at,p.id limit 1
  ) payment on true
  cross join lateral (
    select l.id from scored l where l.prospect_id=d.prospect_id
      and (payment.lead_id is null or payment.lead_id=l.id)
      and (payment.submission_id is null or payment.submission_id=l.submission_id)
      and l.created_at<=case when payment.lead_id is not null or payment.submission_id is not null
        then payment.paid_at else d.created_at end
    order by l.created_at desc,l.id desc limit 1
  ) attributed
  where (d.outcome='won' and d.won_at between d.created_at and now()) or payment.id is not null
), base as (
 select s.*,c.id is not null converted from scored s left join converted c on c.id=s.id
), bands as (
 select band,count(*) leads,count(*) filter(where converted) conversions,
    round(count(*) filter(where converted)::numeric/nullif(count(*),0),4) conversion_rate
 from base group by band
)
select jsonb_build_object('days',least(greatest(p_days,1),730),
 'totals',jsonb_build_object('scored_leads',count(*),'people',count(distinct prospect_id),'conversions',count(*) filter(where converted)),
 'bands',coalesce((select jsonb_agg(to_jsonb(b) order by case band when 'high' then 1 when 'medium' then 2 else 3 end) from bands b),'[]'::jsonb),
 'useful',count(*) filter(where converted)>0 and coalesce((select max(conversion_rate) filter(where band='high')>=max(conversion_rate) filter(where band in('medium','low')) from bands),false)
) from base;
$$;

-- Keep the existing campaign normalization, spend keys and reporting contract.
CREATE OR REPLACE FUNCTION public.get_lead_source_roi(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with bounds as (
  select greatest(
    now()-make_interval(days=>least(greatest(p_days,1),365)),
    coalesce((select sales_reporting_since from public.system_config where id=true), '-infinity'::timestamptz)
  ) since
), visits as (
  select public.normalize_campaign_value('source',utm_source) source,
    public.normalize_campaign_value('medium',utm_medium) medium,
    public.normalize_campaign_value('campaign',utm_campaign) campaign,
    public.website_roi_page_key(landing_page) landing_page,
    count(distinct session_id)::int visitors,
    count(distinct session_id) filter(where event_name='page_engaged')::int engaged_visitors
  from public.funnel_events,bounds where occurred_at>=since
  group by 1,2,3,4
), lead_rows as (
  select l.*,public.normalize_campaign_value('source',l.utm_source) source,
    public.normalize_campaign_value('medium',l.utm_medium) medium,
    public.normalize_campaign_value('campaign',l.utm_campaign) campaign,
    public.website_roi_page_key(l.landing_page) attributed_page,
    row_number() over(partition by l.prospect_id order by l.created_at,l.id) prospect_rank
  from public.eddy_sales_leads l
  cross join bounds
  where l.created_at>=since
), deal_signals as (
  select d.prospect_id,bool_or(d.stage not in ('new_lead','rebooking','cancelled','closed_lost') or d.call_outcome='qualified') qualified,
    count(*)::int deals,count(*) filter(where d.call_completed_at is not null)::int discovery_calls
  from public.eddy_sales_deals d
  cross join bounds where d.created_at>=bounds.since group by d.prospect_id
), proposal_signals as (
  select d.prospect_id,count(p.id)::int proposals,
    count(p.id) filter(where p.status in ('sent','approved'))::int proposals_sent
  from public.proposals p
  join public.eddy_sales_deals d on d.id=p.deal_id and d.prospect_id=p.prospect_id
  cross join bounds where p.created_at>=bounds.since group by d.prospect_id
), payment_signals as (
  select d.prospect_id,count(dp.id) filter(where dp.payment_kind='deposit')::int deposits,
    coalesce(sum(dp.amount),0)::numeric revenue
  from public.eddy_sales_payments dp
  join public.eddy_sales_deals d on d.id=dp.deal_id
  cross join bounds
  where dp.paid_at>=bounds.since
  group by d.prospect_id
), prospect_signals as (
  select prospect_id,d.qualified,d.deals,d.discovery_calls,
    coalesce(p.proposals,0) proposals,coalesce(p.proposals_sent,0) proposals_sent,
    coalesce(pay.deposits,0) deposits,coalesce(pay.revenue,0) revenue
  from deal_signals d full join proposal_signals p using(prospect_id) full join payment_signals pay using(prospect_id)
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
  'landing_page_matching',jsonb_build_object('version','tracking_only_v1','originals_unchanged',true,'cost_keys_unchanged',true,
    'normalized_leads',(select count(*) from lead_rows where attributed_page is distinct from coalesce(nullif(landing_page,''),'Direct / unknown')),
    'retained_query_rows',(select count(*) from metrics where position('?' in landing_page)>0)),
  'summary',(select to_jsonb(t)||jsonb_build_object('roas',case when spend_cents>0 then round(revenue/(spend_cents::numeric/100),2) end) from totals t),
  'campaigns',coalesce((select jsonb_agg(to_jsonb(m) order by m.revenue desc,m.qualified_leads desc,m.leads desc,m.visitors desc) from metrics m),'[]'::jsonb));
$function$;
revoke execute on function public.get_daily_action_queue(),public.get_live_sales_totals(),
  public.get_lead_score_performance(integer),public.get_lead_source_roi(integer) from public,anon,authenticated;
grant execute on function public.get_daily_action_queue(),public.get_live_sales_totals(),
  public.get_lead_score_performance(integer),public.get_lead_source_roi(integer) to service_role;

-- These guarded office actions run only when staff explicitly request scoring.
-- Preserve scheduled scoring and all send gates.
CREATE OR REPLACE FUNCTION public.refresh_eddy_sales_scores(p_days integer DEFAULT 180)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r record; v_count integer:=0;
begin
  for r in select id from public.eddy_sales_leads where created_at>=now()-make_interval(days=>least(greatest(p_days,1),730)) loop
    perform public.score_event_lead(r.id); v_count:=v_count+1;
  end loop;
  return jsonb_build_object('refreshed',v_count,'scoring_version','event-v2');
end $function$;

create function public.override_eddy_sales_score(p_id uuid,p_score integer,p_reason text,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare person uuid;
begin
  if p_score is not null and (p_score not between 0 and 100 or nullif(trim(p_reason),'') is null) then
    raise exception 'Invalid override';
  end if;
  update public.leads l set lead_score_override=p_score,
    lead_score_override_reason=case when p_score is not null then p_reason end,
    lead_score_overridden_by=case when p_score is not null then p_actor end,
    lead_score_overridden_at=case when p_score is not null then now() end
  where l.id=p_id and exists (select 1 from public.eddy_sales_leads s where s.id=l.id)
  returning l.prospect_id into strict person;
  return jsonb_build_object('prospect_id',person,'result',public.score_event_lead(p_id));
end $$;
revoke execute on function public.refresh_eddy_sales_scores(integer),public.override_eddy_sales_score(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.refresh_eddy_sales_scores(integer),public.override_eddy_sales_score(uuid,integer,text,text) to service_role;
