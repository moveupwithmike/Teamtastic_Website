-- Fictional records only, executed after the inventory fixture rolls back.
begin;
create function public.search_page_path(v text) returns text language sql as $$select split_part(v,'?',1)$$;
create temp table dates as select (now() at time zone 'America/Los_Angeles')::date-30 first_day;
create table marketing_performance_snapshots as
select 'google_search_console' platform,now()-offset_days*interval '1 day' fetched_at,null::text error,
  jsonb_build_object('property','sc-domain:teamtastic.events','truncated',false,'lookback_days',28,
    'startDate',first_day-offset_days,'endDate',first_day+27-offset_days,
    'pages','[{"page":"/pricing","clicks":4,"impressions":120,"position":6}]'::jsonb) metrics
from dates cross join (values(0),(28)) periods(offset_days);
create temp table bounds as select first_day::timestamp at time zone 'America/Los_Angeles' lo,
  (first_day+28)::timestamp at time zone 'America/Los_Angeles' hi from dates;
create table funnel_events as
select '/pricing?utm_content=test' landing_page,session_id,event_name,lo+seconds*interval '1 second' occurred_at
from bounds cross join (values
  (1,'landing_page_viewed',0),(1,'landing_page_viewed',1),(1,'pricing_cta_clicked',2),(1,'pricing_cta_clicked',3),
  (1,'lead_submit_attempted',4),(1,'lead_captured',5),(1,'lead_captured',6),
  (2,'landing_page_viewed',1),(2,'lead_captured',2),(2,'lead_submit_attempted',3),
  (3,'lead_captured',5),(4,'landing_page_viewed',-1)) v(session_id,event_name,seconds);
insert into funnel_events select '/pricing',5,'landing_page_viewed',hi from bounds;
create table eddy_sales_leads as
select n id,n prospect_id,lo+interval '1 day' created_at,65 lead_score,
  '{"entry_page":"/pricing"}'::jsonb context,'/other' landing_page from bounds cross join generate_series(1,2) n;
create table eddy_sales_bookings as
select 1 lead_id,1 prospect_id,lo+interval '2 days' created_at,'confirmed' status,null::timestamptz cancelled_at
from bounds cross join generate_series(1,2);
create table eddy_sales_payments as
select n lead_id,n prospect_id,n deal_id,lo+interval '3 days' paid_at from bounds cross join generate_series(1,2) n;
create table eddy_sales_deals as
select n id,null::timestamptz cancelled_at,'won' stage,0 amount_refunded,'none' refund_status from generate_series(1,2) n;
create table deal_payments as select 2 deal_id,2 stripe_event_id;
create table stripe_events as select 2 id,22 stripe_payment_intent_id;
create table refunds as select 2 stripe_event_id,22 stripe_payment_intent_id;
create temporary view comparison(report) as
