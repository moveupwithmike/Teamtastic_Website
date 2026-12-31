-- Run with psql -X -v ON_ERROR_STOP=1 -f this-file.sql in an EMPTY disposable PG15+ database.
-- These are synthetic fixtures. The transaction is rolled back even on success.
begin;
create role anon;
create role authenticated;
create role service_role;
create table public.bookings (
  id uuid, prospect_id uuid, lead_id uuid, status text, source text, context jsonb, created_at timestamptz
);
create table public.campaign_ad_spend (
  id uuid, spend_date date, utm_source text, utm_medium text, utm_campaign text, landing_page text, spend_cents int4, currency text, created_at timestamptz
);
create table public.deal_payments (
  id uuid, deal_id uuid, stripe_event_id uuid, amount numeric, currency text, payment_kind text, paid_at timestamptz, created_at timestamptz
);
create table public.deals (
  id uuid, prospect_id uuid, primary_booking_id uuid, client_id uuid, title text, stage text, outcome text, currency text, next_action text, next_action_due_at timestamptz, won_at timestamptz, source text, created_at timestamptz, call_outcome text, call_completed_at timestamptz
);
create table public.funnel_events (
  id int8, session_id uuid, submission_id uuid, event_name text, landing_page text, utm_source text, utm_medium text, utm_campaign text, occurred_at timestamptz, created_at timestamptz
);
create table public.lead_score_history (
  id int8, lead_id uuid
);
create table public.leads (
  id uuid, status text, lead_score int4, created_at timestamptz, submission_id uuid, landing_page text, utm_source text, utm_medium text, utm_campaign text, context jsonb, prospect_id uuid, lead_score_override int4, lead_score_override_reason text, lead_score_overridden_by text, lead_score_overridden_at timestamptz, audience_type text
);
create table public.messages (
  id uuid, prospect_id uuid, status text, classification text, created_at timestamptz
);
create table public.outreach_drafts (
  id uuid, prospect_id uuid, status text, created_at timestamptz
);
create table public.production_record_classification_status (
  record_type text, record_id uuid, classification text, classified_at timestamptz
);
create table public.proposals (
  id uuid, deal_id uuid, prospect_id uuid, currency text, status text, created_at timestamptz
);
create table public.prospects (
  id uuid, source text, status text, created_at timestamptz, audience_type text
);
create table public.sales_response_drafts (
  id uuid, lead_id uuid, prospect_id uuid, deal_id uuid, status text, created_at timestamptz
);
create table public.stripe_events (
  id uuid, stripe_event_id text, stripe_session_id text, lead_id uuid, submission_id uuid, currency text, payment_status text, paid_at timestamptz, created_at timestamptz, payment_kind text, stripe_payment_intent_id text, livemode bool
);
create table public.system_config (
  id bool, sales_reporting_since timestamptz
);
create table public.tasks (
  id uuid, prospect_id uuid, client_id uuid, title text, description text, status text, priority text, due_at timestamptz, source text, created_at timestamptz
);
create function public.normalize_campaign_value(text,text) returns text language sql as $$select coalesce($2,'direct')$$;
create function public.website_roi_page_key(text) returns text language sql as $$select coalesce($1,'Direct / unknown')$$;
create function public.score_event_lead(uuid) returns jsonb language sql as $$select '{}'::jsonb$$;
\ir ../migrations/20261231062811_eddy_verified_sales_reporting.sql

do $$
declare
  buyer uuid:=gen_random_uuid(); archived uuid:=gen_random_uuid(); qa uuid:=gen_random_uuid();
  seed uuid:=gen_random_uuid(); first_form uuid:=gen_random_uuid(); second_form uuid:=gen_random_uuid();
  qa_form uuid:=gen_random_uuid(); deal uuid:=gen_random_uuid(); event uuid; i int; queue jsonb; stats jsonb;
begin
  if has_table_privilege('authenticated','eddy_sales_leads','select')
    or has_table_privilege('anon','eddy_review_directory','select')
    or has_table_privilege('service_role','eddy_sales_leads','update')
    or has_function_privilege('authenticated','override_eddy_sales_score(uuid,integer,text,text)','execute')
    or not has_function_privilege('service_role','get_daily_action_queue()','execute') then
    raise exception 'unexpected privileges';
  end if;
  insert into system_config values(true,now()-interval '1 year');
  insert into prospects(id,status,created_at) values
    (buyer,'new',now()),(archived,'previous_inquiry',now()),(qa,'new',now()),(seed,'qualified',now());
  insert into production_record_classification_status
    select 'prospect',id,case id when qa then 'test_qa' when seed then 'research_seed' else 'production' end,null
    from prospects;
  insert into leads(id,prospect_id,created_at,lead_score,context) values
    (first_form,buyer,now()-interval '4 days',75,'{}'),(second_form,buyer,now()-interval '2 days',40,'{}'),
    (qa_form,qa,now(),90,'{}'),(gen_random_uuid(),archived,now(),90,'{}'),
    (gen_random_uuid(),buyer,now(),90,'{"synthetic_test":true}'),
    (gen_random_uuid(),buyer,now()-interval '2 years',75,'{}'),
    (gen_random_uuid(),seed,now(),70,'{}');
  insert into production_record_classification_status select 'lead',id,'production',null from leads;
  insert into leads(id,prospect_id,created_at,lead_score) values(gen_random_uuid(),buyer,now(),90);
  insert into sales_response_drafts(id,lead_id,prospect_id,created_at) values(gen_random_uuid(),qa_form,buyer,now());
  if (select count(*) from eddy_review_directory)<>2 or exists(select from eddy_sales_response_drafts)
    or (select count(*) from eddy_sales_prospects)<>1 then raise exception 'unsafe mixed classification'; end if;
  begin
    perform override_eddy_sales_score(qa_form,50,'staff review','owner');
    raise exception 'QA override succeeded';
  exception when no_data_found then null; end;
  perform override_eddy_sales_score(first_form,75,'staff review','owner');
  if refresh_eddy_sales_scores()->>'refreshed'<>'2' then raise exception 'refresh escaped scope'; end if;
  insert into tasks(id,prospect_id,source,status,created_at,due_at)
    select gen_random_uuid(),archived,'holiday_sla','open',now(),now()-interval '7 days' from generate_series(1,76);
  insert into tasks(id,prospect_id,source,status,created_at)
    select gen_random_uuid(),buyer,unnest(array['production_incident','launch_watchlist','inbound_lead:'||qa_form,'inbound_lead:'||first_form]),'open',now();
  insert into tasks(id,prospect_id,source,status,created_at)
    select gen_random_uuid(),buyer,'review','open',now() from generate_series(1,100);
  insert into production_record_classification_status select 'task',id,'production',null from tasks;
  queue:=get_daily_action_queue();
  if jsonb_array_length(queue)<>100 or queue->0->>'total_count'<>'101' or queue->0->>'source'<>'inbound_lead:'||first_form
    or exists(select from eddy_sales_tasks where prospect_id=archived) then raise exception 'task scope, ranking or count'; end if;
  insert into deals(id,prospect_id,stage,outcome,created_at) values(deal,buyer,'rebooking','open',now()-interval '1 day');
  insert into production_record_classification_status values('deal',deal,'production',null);
  if get_lead_score_performance()#>>'{totals,conversions}'<>'0' then raise exception 'open rebooking counted'; end if;
  update deals set outcome='won',won_at=now();
  if get_lead_score_performance()#>>'{totals,conversions}'<>'1' then raise exception 'win should count once'; end if;
  update deals set outcome='open',won_at=null;
  for i in 1..5 loop
    event:=gen_random_uuid();
    insert into stripe_events(id,stripe_payment_intent_id,lead_id,payment_status,livemode)
      values(event,case when i<=2 then 'same' else i::text end,case when i=5 then qa_form else first_form end,
        case when i=4 then 'unpaid' else 'paid' end,i<>3);
    insert into deal_payments(id,deal_id,stripe_event_id,payment_kind,amount,currency,paid_at)
      values(gen_random_uuid(),deal,event,'deposit',25,'USD',now());
  end loop;
  stats:=get_live_sales_totals();
  if not stats @> '{"leads_30d":2,"people_30d":1,"deposits_30d":1,"revenue_30d":25}' then
    raise exception 'totals %',stats; end if;
  stats:=get_lead_score_performance();
  if not stats->'totals' @> '{"scored_leads":2,"people":1,"conversions":1}' or stats#>>'{bands,0,conversions}'<>'1' then
    raise exception 'attribution %',stats; end if;
  stats:=get_lead_source_roi();
  if not stats->'summary' @> '{"leads":2,"deposits":1,"revenue":25}' then raise exception 'ROI %',stats; end if;
  update production_record_classification_status set classification='test_qa' where record_type='deal';
  if get_lead_score_performance()#>>'{totals,conversions}'<>'0' or exists(select from eddy_sales_payments)
    then raise exception 'QA deal counted'; end if;
end $$;
rollback;
