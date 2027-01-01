-- Proposed read-only comparison. Search Console reports by Pacific calendar day.
set local lock_timeout='3s';
create function public.get_eddy_conversion_review() returns jsonb
language sql stable security invoker set search_path='' set jit=off as $review$
with latest as (
  select metrics,fetched_at,error from public.marketing_performance_snapshots
  where platform='google_search_console' order by fetched_at desc limit 1
), anchor as (
  select (metrics->>'startDate')::date first_day,metrics,fetched_at from latest
  where error is null and fetched_at between now()-interval '48 hours' and now()
    and metrics->>'truncated'='false' and metrics->>'lookback_days'='28'
    and metrics->>'property' in ('sc-domain:teamtastic.events','https://www.teamtastic.events/','https://teamtastic.events/')
    and (metrics->>'endDate')::date=(metrics->>'startDate')::date+27
    and (metrics->>'endDate')::date between (now() at time zone 'America/Los_Angeles')::date-5
      and (now() at time zone 'America/Los_Angeles')::date-3
), windows as (
  select first_day,metrics from anchor
  union all
  (select a.first_day-28,s.metrics from anchor a join public.marketing_performance_snapshots s
    on s.platform='google_search_console' and s.error is null and s.metrics->>'truncated'='false'
    and s.metrics->>'property'=a.metrics->>'property'
    and s.metrics->>'startDate'=(a.first_day-28)::text and s.metrics->>'endDate'=(a.first_day-1)::text
    and s.metrics->>'lookback_days'='28' and s.fetched_at<a.fetched_at
   order by s.fetched_at desc limit 1)
), periods as (
  select first_day,first_day::timestamp at time zone 'America/Los_Angeles' lo,
    (first_day+28)::timestamp at time zone 'America/Los_Angeles' hi,metrics
  from windows
), search as (
  select p.first_day,s->>'page' path,s->'clicks' clicks,s->'impressions' impressions,s->'position' position
  from periods p cross join lateral jsonb_array_elements(p.metrics->'pages') s
), events as materialized (
  select p.first_day, public.search_page_path(f.landing_page) path,f.session_id,f.event_name,f.occurred_at
  from periods p join public.funnel_events f on f.occurred_at>=p.lo and f.occurred_at<p.hi
  where f.session_id is not null and f.event_name in ('landing_page_viewed','pricing_cta_clicked',
    'deposit_cta_clicked','booking_call_clicked','lead_submit_attempted','lead_captured')
), views as (
  select first_day,path,session_id,min(occurred_at) started from events
  where event_name='landing_page_viewed' group by 1,2,3
), journeys as (
  select v.first_day,v.path,v.session_id,
    bool_or(e.event_name in ('pricing_cta_clicked','deposit_cta_clicked','booking_call_clicked')) clicked,
    min(e.occurred_at) filter(where e.event_name='lead_submit_attempted') attempted,
    max(e.occurred_at) filter(where e.event_name='lead_captured') captured
  from views v join events e using(first_day,path,session_id)
  where e.occurred_at>=v.started group by 1,2,3
), traffic as (
  select first_day,path,count(*) visits,count(*) filter(where clicked) actions,
    count(attempted) attempts,count(*) filter(where captured>=attempted) completions
  from journeys group by 1,2
), leads as materialized (
  select p.first_day,p.hi,l.id,l.prospect_id,l.created_at,l.lead_score,
    public.search_page_path(coalesce(nullif(l.context->>'entry_page',''),l.landing_page)) path
  from periods p join public.eddy_sales_leads l on l.created_at>=p.lo and l.created_at<p.hi
), outcomes as (
  select l.first_day,l.path,count(*) inquiries,count(*) filter(where l.lead_score>=60) scored,
    count(*) filter(where exists(
      select from public.eddy_sales_payments m join public.eddy_sales_deals d on d.id=m.deal_id
      where m.lead_id=l.id and m.prospect_id=l.prospect_id and m.paid_at>=l.created_at and m.paid_at<l.hi
        and d.cancelled_at is null and d.stage<>'cancelled' and d.amount_refunded=0 and d.refund_status='none'
        and not exists (
          select from public.deal_payments dp join public.stripe_events s on s.id=dp.stripe_event_id
          join public.refunds r on r.stripe_event_id=s.id or r.stripe_payment_intent_id=s.stripe_payment_intent_id
          where dp.deal_id=m.deal_id
        )
    )) paid,
    count(*) filter(where exists(select from public.eddy_sales_bookings b
      where b.lead_id=l.id and b.prospect_id=l.prospect_id and b.created_at>=l.created_at and b.created_at<l.hi
        and b.status in ('confirmed','completed') and b.cancelled_at is null)) booked
  from leads l group by 1,2
), paths as (
  select first_day,path from search union select first_day,path from traffic union select first_day,path from outcomes
), summary as (
  select k.first_day,k.path,s.clicks,s.impressions,s.position,
    coalesce(t.visits,0) visits,coalesce(t.actions,0) actions,coalesce(t.attempts,0) attempts,
    coalesce(t.completions,0) completions,coalesce(o.inquiries,0) inquiries,
    coalesce(o.scored,0) scored,coalesce(o.booked,0) booked,coalesce(o.paid,0) paid
  from paths k left join search s using(first_day,path)
  left join traffic t using(first_day,path) left join outcomes o using(first_day,path)
  where k.path ~ '^/([a-z0-9-]+/)*[a-z0-9-]*$' and length(k.path)<=200
  order by k.first_day desc,k.path limit 601
)
select jsonb_build_object('version',1,'asOf',now(),'first',a.first_day,'sourceAt',a.fetched_at,
  'prior',exists(select from periods where first_day=a.first_day-28),
  'rows',coalesce((select jsonb_agg(to_jsonb(r)) from summary r),'[]'::jsonb))
from anchor a
$review$;
revoke all on function public.get_eddy_conversion_review() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_conversion_review() to service_role;
