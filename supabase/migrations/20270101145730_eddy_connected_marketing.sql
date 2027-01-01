-- Proposed reporting reader only. No refresh, schedule, source writes or grants to browsers.
set local lock_timeout = '3s';
create function public.get_eddy_connected_marketing() returns jsonb
language sql stable security invoker set search_path='' set jit=off as $report$
with bounds as (
  select now() stamp, date_trunc('day',now(),'UTC') until_at
), period as (
  select *, until_at - interval '672 hours' since_at from bounds
), inventory as materialized (
  select d.id,d.channel,d.title,d.target_page,d.status,d.revision,d.created_at,d.published_at,
    coalesce(nullif(d.caption,''),d.body_text) copy,d.tracked_url,d.utm_source,d.utm_medium,d.utm_campaign,d.utm_content,
    count(*) over(partition by d.utm_source,d.utm_campaign,d.utm_content) uses,
    count(*) over() expected
  from public.distribution_items d
  order by d.created_at desc,d.id limit 251
), tagged as materialized (
  select i.*, coalesce(i.uses=1 and i.utm_source=i.channel and i.utm_medium='organic_distribution'
    and i.utm_campaign ~ '^[A-Za-z0-9_-]{1,180}$' and i.utm_content ~ '^[A-Za-z0-9_-]{1,180}$'
    and i.target_page ~ '^/([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]*$'
    and i.tracked_url='https://www.teamtastic.events'||i.target_page||'?utm_source='||i.channel
      ||'&utm_medium=organic_distribution&utm_campaign='||i.utm_campaign||'&utm_content='||i.utm_content,false) valid_url,
    coalesce(i.tracked_url=any(regexp_split_to_array(i.copy,'[[:space:]]+')),false) in_copy
  from inventory i
), eligible as materialized (
  select t.*,greatest(t.published_at,p.since_at) start_at,p.until_at
  from tagged t cross join period p
  where t.status='published' and t.published_at>=t.created_at and t.published_at<p.until_at
    and t.valid_url and t.in_copy
), traffic as materialized (
  select e.id, count(distinct f.session_id) filter(where f.event_name='landing_page_viewed') visits,
    count(distinct f.session_id) filter(where f.event_name='page_engaged') engaged,
    count(distinct f.session_id) filter(where f.event_name='lead_submit_attempted') attempts,
    count(distinct f.submission_id) filter(where f.event_name='lead_captured') captures
  from eligible e join public.funnel_events f using(utm_source,utm_medium,utm_campaign,utm_content)
  where f.occurred_at>=e.start_at and f.occurred_at<e.until_at
  group by e.id
), leads as materialized (
  select l.id,l.prospect_id,l.submission_id,l.created_at,l.lead_score,
    case when l.created_at>=e.start_at then e.id end item
  from public.eddy_sales_leads l cross join period p
  left join eligible e on (e.utm_source,e.utm_medium,e.utm_campaign,e.utm_content)=
      (l.utm_source,l.utm_medium,l.utm_campaign,l.utm_content)
  where l.created_at>=p.since_at and l.created_at<p.until_at
), calls as (
  select l.item,count(distinct b.id) appointments
  from leads l join public.eddy_sales_bookings b on b.lead_id=l.id and b.prospect_id=l.prospect_id
  cross join period p where l.item is not null and b.status in ('confirmed','completed')
    and b.created_at>=l.created_at and b.created_at<p.until_at and b.cancelled_at is null
  group by l.item
), receipts as materialized (
  -- Require direct evidence. A shared prospect, title or company cannot establish credit.
  select m.id,m.deal_id,m.amount,m.payment_kind,l.item,l.id lead,
    count(*) over(partition by m.id) matches
  from public.eddy_sales_payments m join public.eddy_sales_deals d on d.id=m.deal_id
  join leads l on l.prospect_id=m.prospect_id and l.created_at<=m.paid_at
    and (m.lead_id is not null or m.submission_id is not null)
    and (m.lead_id is null or m.lead_id=l.id) and (m.submission_id is null or m.submission_id=l.submission_id)
  cross join period p
  where m.paid_at<p.until_at and lower(m.currency)='usd' and d.cancelled_at is null and d.stage<>'cancelled'
    and d.amount_refunded=0 and d.refund_status='none'
    and not exists (
      select from public.deal_payments dp join public.stripe_events s on s.id=dp.stripe_event_id
      join public.refunds r on r.stripe_event_id=s.id or r.stripe_payment_intent_id=s.stripe_payment_intent_id
      where dp.deal_id=m.deal_id
    )
), paid as (
  select item,count(distinct deal_id) paid_deals,
    count(*) filter(where payment_kind='deposit') deposits,round(sum(amount)*100) cents
  from receipts where item is not null and matches=1
    and deal_id in (select deal_id from receipts group by deal_id having count(distinct lead)=1 and max(matches)=1)
  group by item
), outcomes as (
  select item,count(*) verified,count(*) filter(where lead_score>=60) scored from leads group by item
), coverage as (
  select e.id,count(distinct s.snapshot_date) days
  from eligible e join public.social_measurement_snapshots s on s.item_id=e.id and s.content_key=e.utm_content
    and s.platform=e.utm_source and s.snapshot_date>=(e.start_at at time zone 'UTC')::date
    and s.snapshot_date<(e.until_at at time zone 'UTC')::date
  group by e.id
)
select jsonb_build_object('version',1,'asOf',p.stamp,'since',p.since_at,'until',p.until_at,
  'expected',coalesce((select max(expected) from inventory),0),
  'unattributed',(select count(*) from leads where item is null),
  'verified',(select count(*) from leads),
  'items',coalesce((select jsonb_agg(jsonb_build_object(
    'id',t.id,'title',left(t.title,301),'channel',t.channel,'target',left(t.target_page,501),
    'copy',left(t.copy,10001),'status',t.status,'created',t.created_at,'revision',t.revision,
    'campaign',left(t.utm_campaign,201),'collision',t.uses>1,'valid',t.valid_url,'linked',t.in_copy,
    'published',t.published_at,'metrics',case when e.id is not null then jsonb_build_object(
      'days',coalesce(c.days,0),'visits',coalesce(f.visits,0),'engaged',coalesce(f.engaged,0),
      'attempts',coalesce(f.attempts,0),'captures',coalesce(f.captures,0),
      'verified',coalesce(o.verified,0),'scored',coalesce(o.scored,0),'appointments',coalesce(b.appointments,0),
      'paidDeals',coalesce(a.paid_deals,0),'deposits',coalesce(a.deposits,0),'cents',coalesce(a.cents,0))
      end) order by t.created_at desc,t.id)
    from tagged t left join eligible e on e.id=t.id left join traffic f on f.id=t.id
    left join outcomes o on o.item=t.id left join calls b on b.item=t.id
    left join paid a on a.item=t.id left join coverage c on c.id=t.id),'[]'::jsonb))
from period p
$report$;
revoke all on function public.get_eddy_connected_marketing() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_connected_marketing() to service_role;
