-- Run in a fresh, disposable PostgreSQL instance only.
\ir fixtures/eddy-rebooking.sql
create table public.companies(id uuid primary key,name text);
create table public.mailbox_sync_state(provider text,status text,last_synced_at timestamptz);
create table public.latest_production_record_classifications(record_id uuid,record_type text,classification text);
grant select on companies,mailbox_sync_state,latest_production_record_classifications to service_role;

-- Phase 0C's exact pending-call projection, independent of its write routines.
create view public.eddy_pending_call_outcomes with (security_invoker=true) as
select b.*, d.id as outcome_deal_id
from public.eddy_sales_bookings b
join public.eddy_sales_deals d on d.primary_booking_id=b.id and d.prospect_id=b.prospect_id
where b.status='confirmed' and b.ends_at<=now()
  and b.cancelled_at is null and b.rescheduled_to_id is null
  and d.outcome='open' and d.stage='call_booked'
  and d.call_outcome is null and d.call_completed_at is null
  and not exists (select from public.deals other where other.primary_booking_id=b.id and other.id<>d.id);

revoke all on public.eddy_pending_call_outcomes from public,anon,authenticated,service_role;
grant select on public.eddy_pending_call_outcomes to service_role;

\ir ../migrations/20261231154418_eddy_morning_sales_brief.sql

\ir fixtures/eddy-sale.sql
create function pg_temp.contact(label text, kind text default 'production') returns uuid
language plpgsql as $$
declare p uuid:=gen_random_uuid();
begin
  insert into public.prospects(id,full_name,email,email_normalized,status,created_at)
    values(p,label,p||'@example.invalid',p||'@example.invalid','new',now()-interval '10 days');
  insert into production_record_classification_status values('prospect',p,kind,now());
  return p;
end $$;

create function pg_temp.task(p uuid,src text, urgency text default 'normal', kind text default 'production')
returns uuid language plpgsql as $$
declare k uuid:=gen_random_uuid();
begin
  insert into tasks(id,prospect_id,source,status,priority,due_at,created_at,title)
    values(k,p,src,'open',urgency,now()-interval '5 minutes',now()-interval '1 hour','Private task');
  insert into production_record_classification_status values('task',k,kind,now());
  return k;
end $$;

-- Exercise all six groups using the real invoker, classification and payment views.
do $$
declare
  prospect uuid:=pg_temp.contact('Example inquiry'); inquiry uuid:=gen_random_uuid();
  followup uuid:=pg_temp.contact('Example follow-up'); offer uuid:=pg_temp.contact('Example proposal');
  seed uuid:=pg_temp.contact('Example research','research_seed'); customer uuid; completed uuid;
  call_owner uuid; booking uuid:=gen_random_uuid(); result jsonb; before_state text;
  day_start timestamptz:=date_trunc('day',now(),'America/New_York');
  today date:=(now() at time zone 'America/New_York')::date;
begin
  if has_function_privilege('anon','public.get_eddy_morning_sales_brief()','execute')
    or has_function_privilege('authenticated','public.get_eddy_morning_sales_brief()','execute')
    or not has_function_privilege('service_role','public.get_eddy_morning_sales_brief()','execute')
    or has_table_privilege('service_role','automation.eddy_rebooking_review_queue','select')
    or not exists (select from pg_proc where oid='public.get_eddy_morning_sales_brief()'::regprocedure
      and not prosecdef and provolatile='s' and 'search_path=""'=any(proconfig))
    then raise exception 'Authority changed'; end if;
  insert into mailbox_sync_state values('gmail','healthy',now());
  insert into eddy_review.historical_contacts(workbook_sha256,source_row,record_date,source_status,evidence_match)
    select 'ab5b0f555971bf85b1d269a7336bcf364bab63d1ddb6a2d0199e34422d75b062',i,'2024-01-01','Verify details','name'
    from generate_series(8,394) i;
  for i in 1..7 loop perform pg_temp.sale(110,'previous'); end loop;
  perform pg_temp.sale(110,'qa');
  perform pg_temp.task(pg_temp.contact('Internal incident'),'production_incident','urgent');
  perform pg_temp.task(pg_temp.contact('Fixture','test_qa'),'manual','urgent');
  for i in 1..80 loop
    perform pg_temp.task(pg_temp.contact('Cancelled'),'manual');
  end loop;
  update tasks set status='cancelled' where source='manual';
  if public.get_eddy_morning_sales_brief()->'sections'<>'{}'::jsonb then raise exception 'Archive leak';end if;

  insert into leads(id,prospect_id,created_at,lead_score,package_interest,company)
    values(inquiry,prospect,day_start,81,'Team trivia','Example company');
  insert into production_record_classification_status values('lead',inquiry,'production',now());
  insert into sales_response_drafts(id,lead_id,prospect_id,status,recipient_email,created_at,updated_at)
    values(gen_random_uuid(),inquiry,prospect,'draft',prospect||'@example.invalid',now(),now());
  perform pg_temp.task(prospect,'inbound_lead:'||inquiry);
  perform pg_temp.task(followup,'manual');
  perform pg_temp.task(followup,'inbound_reply');
  perform pg_temp.task(seed,'manual_apollo_enrichment','normal','research_seed');
  perform pg_temp.task(seed,'manual_apollo_enrichment','normal','research_seed');
  insert into deals(id,prospect_id,stage,outcome,created_at,next_action_due_at)
    values(gen_random_uuid(),followup,'qualified','open',now()-interval '2 days',now()),
          (gen_random_uuid(),offer,'proposal_sent','open',now()-interval '2 days',now());
  insert into production_record_classification_status
    select 'deal',id,'production',now() from deals where prospect_id in (offer,followup);
  insert into proposals(id,deal_id,prospect_id,status,created_at,sent_at,provider_message_id,expires_on,recipient_email)
    select gen_random_uuid(),id,offer,'sent',now()-interval '2 days',now()-interval '1 day','demo',today+5,offer||'@example.invalid'
    from deals where prospect_id=offer;
  completed:=pg_temp.sale(95);
  select prospect_id into strict customer from deals where event_id=completed;
  perform pg_temp.task(customer,'payment_refund_review','urgent');
  perform pg_temp.sale(97);
  perform pg_temp.sale(89);
  if automation.process_rebooking_eligibilities()<>2 then raise exception 'Review fixtures missing';end if;
  select md5(jsonb_agg(t order by t.id)::text) into before_state from tasks t;
  set local role service_role;
  result:=public.get_eddy_morning_sales_brief();
  if result is distinct from public.get_eddy_morning_sales_brief() then raise exception 'Non-repeatable snapshot'; end if;
  reset role;
  if (select count(*) from jsonb_each(result->'sections') where value->>'total'='1')<>6
    or result#>>'{sections,inquiries,cards,0,communication}' is distinct from 'draft'
    or result#>>'{sections,previous,cards,0,reason}' is distinct from 'cooldown'
    or result::text ~* 'example.invalid|Private task|Internal incident|Cancelled|Fixture'
    or result->>'mailboxCurrent'<>'true' then raise exception 'Wrong assignment or projection %',result; end if;
  if before_state is distinct from (select md5(jsonb_agg(t order by t.id)::text) from tasks t)
    or exists(select from sequence_enrollments) or exists(select from messages)
    or (select count(*) from eddy_previously_hosted)<>387 then raise exception 'Unexpected side effect'; end if;

  update proposals set status='approved';
  update sales_response_drafts set recipient_email='other@example.invalid';
  update mailbox_sync_state set last_synced_at=now()-interval '2 hours';
  result:=public.get_eddy_morning_sales_brief();
  if result->'sections' ? 'proposals' or result->>'mailboxCurrent'<>'false'
    or result#>>'{sections,inquiries,cards,0,communication}' is distinct from 'none'
    then raise exception 'Approval, mailbox or recipient mismatch';end if;
  update proposals set status='sent',expires_on=today-1;
  insert into messages(id,prospect_id,created_at,direction,sent_at,message_type,status)
    values(gen_random_uuid(),prospect,now(),'outbound',now(),'manual','sent');
  update tasks set status='completed' where prospect_id=customer;
  if (select count(*) from automation.eddy_rebooking_review_queue)<>2 then raise exception 'Queue fixture';end if;
  insert into suppression_list select email_normalized from prospects where id=customer or id=seed;
  result:=public.get_eddy_morning_sales_brief();
  if result->'sections' ?| array['inquiries','proposals','research','customers'] or
    result#>>'{sections,previous,total}' is distinct from '1' or
    not (result#>'{sections,followups,cards}' @> '[{"reason":"expired"}]'::jsonb)
    then raise exception 'Reply, expiry or suppression ignored %',result; end if;
  -- A newer message displaces the sent offer. An existing confirmed booking
  -- displaces the earlier unanswered inquiry. A past call is never assumed attended.
  update proposals set expires_on=today+5;
  insert into messages(id,prospect_id,created_at,direction,received_at,classification,classification_confidence)
    values(gen_random_uuid(),offer,now(),'inbound',now(),'pricing_request',0.98);
  insert into bookings(id,lead_id,prospect_id,created_at,starts_at,status)
    values(booking,inquiry,prospect,now(),now()+interval '2 days','confirmed');
  insert into production_record_classification_status values('booking',booking,'production',now());
  delete from messages where prospect_id=prospect;
  call_owner:=pg_temp.contact('Call review');
  insert into bookings(id,prospect_id,created_at,starts_at,ends_at,status)
    values(gen_random_uuid(),call_owner,now()-interval '1 day',now()-interval '2 hours',now()-interval '1 hour','confirmed');
  insert into production_record_classification_status select 'booking',id,'production',now() from bookings where prospect_id=call_owner;
  insert into deals(id,prospect_id,primary_booking_id,stage,outcome,created_at)
    select gen_random_uuid(),call_owner,id,'call_booked','open',created_at from bookings where prospect_id=call_owner;
  insert into production_record_classification_status select 'deal',id,'production',now() from deals where prospect_id=call_owner;
  result:=public.get_eddy_morning_sales_brief();
  if result->'sections' ?| array['proposals','inquiries'] or not
    (result#>'{sections,followups,cards}' @> '[{"reason":"call"},{"reason":"response"}]'::jsonb)
    then raise exception 'Older action was not superseded %',result;end if;

  update deals set call_outcome='qualified' where prospect_id=call_owner;
  update bookings set status='cancelled' where id=booking;
  update leads set created_at=day_start-interval '1 second' where id=inquiry;
  update messages set received_at=now()-interval '2 days' where prospect_id=offer;
  result:=public.get_eddy_morning_sales_brief();
  if result->'sections' ? 'inquiries' or result#>>'{sections,proposals,total}' is distinct from '1'
    or result#>'{sections,followups,cards}' @> '[{"reason":"call"}]'::jsonb then raise exception 'Boundary or outcome failed'; end if;
  update leads set unsubscribed=true where id=inquiry;
  for i in 1..105 loop
    perform pg_temp.task(pg_temp.contact('Bulk review '||i,'research_seed'),'manual_apollo_enrichment','normal','research_seed');
  end loop;
  result:=public.get_eddy_morning_sales_brief();
  if result#>>'{sections,research,total}' is distinct from '105'
    or jsonb_array_length(result#>'{sections,research,cards}')<>12
    or result::text like '%Example inquiry%' then raise exception 'Pagination or opt-out failed';end if;

  -- An additional inquiry is a distinct event even when both have one owner.
  insert into leads(id,prospect_id,created_at,lead_score,package_interest,company)
    select gen_random_uuid(),followup,day_start,88,'Event '||n.i,'Same employer' from generate_series(1,2) as n(i);
  insert into production_record_classification_status
    select 'lead',id,'production',now() from leads where prospect_id=followup;
  result:=public.get_eddy_morning_sales_brief();
  if result#>>'{sections,inquiries,total}' is distinct from '2' then raise exception 'Separate events collapsed';end if;
  update leads set context='{"synthetic_test":true}' where prospect_id=followup;
  if public.get_eddy_morning_sales_brief()->'sections' ? 'inquiries' then raise exception 'QA contamination';end if;
  delete from system_config;
  if public.get_eddy_morning_sales_brief() is not null then raise exception 'Missing configuration looked healthy';end if;
end $$;
rollback;
