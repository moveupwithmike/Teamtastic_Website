-- Fixture prefix for scripts/test-eddy-connected-marketing.sh only.
begin;
create table distribution_items as
select n id,'linkedin' channel,'Test' title,'/sample' target_page,
  case when n=5 then 'draft' else 'published' end status,0 revision,
  now()-interval '20 days' created_at,now()-interval '10 days' published_at,
  case when n=4 then 'Missing link' else 'Hello '||url end caption,'' body_text,url tracked_url,
  'linkedin' utm_source,'organic_distribution' utm_medium,'one' utm_campaign,tag utm_content
from (values(1,'a'),(2,'b'),(3,'b'),(4,'c'),(5,'d')) as versions(n,tag)
cross join lateral (select 'https://www.teamtastic.events/sample?utm_source=linkedin&utm_medium=organic_distribution&utm_campaign=one&utm_content='||tag url) t;
create table funnel_events as
select 'linkedin' utm_source,'organic_distribution' utm_medium,'one' utm_campaign,'a' utm_content,
  now()-interval '5 days' occurred_at,'secret-person' session_id,ev event_name,sub submission_id
from (values ('landing_page_viewed',null),('landing_page_viewed',null),('page_engaged',null),
  ('lead_submit_attempted',null),('lead_captured',1),('lead_captured',2),('lead_captured',2)) v(ev,sub);
create table eddy_sales_leads as
select n id,n prospect_id,n submission_id,now()-age*interval '1 day' created_at,
  case when n=1 then 60 else 40 end lead_score,'linkedin' utm_source,'organic_distribution' utm_medium,
  'one' utm_campaign,tag utm_content
from (values(1,6,'a'),(2,6,'a'),(3,6,'a'),(4,11,'a'),(5,4,'b')) l(n,age,tag);
create table eddy_sales_bookings as
select n id,1 lead_id,owner_id prospect_id,now()-interval '4 days' created_at,state status,null::timestamptz cancelled_at
from (values(1,1,'confirmed'),(2,2,'confirmed'),(3,1,'cancelled')) b(n,owner_id,state);
create table eddy_sales_deals as
select n id, null::timestamptz cancelled_at,'won' stage,0 amount_refunded,'none' refund_status
from generate_series(1,3) n;
create table eddy_sales_payments as
select n id, owner_id deal_id,owner_id prospect_id,lead lead_id,sub submission_id,now()-interval '3 days' paid_at,
  'USD' currency,amount::numeric amount,kind payment_kind
from (values(1,1,1,1,20,'deposit'),(2,1,null,1,100,'balance'),(3,2,2,2,500,'deposit'),
  (4,1,null,null,1000,'deposit'),(5,3,3,2,10,'deposit')) v(n,owner_id,lead,sub,amount,kind);
create table deal_payments as select 2 deal_id,20 stripe_event_id;
create table stripe_events as select 20 id,21 stripe_payment_intent_id;
create table refunds as select null::int stripe_event_id,21 stripe_payment_intent_id;
create table social_measurement_snapshots as
select 1 item_id,'a' content_key,'linkedin' platform,current_date-4 snapshot_date;
create temporary table result(report) as
