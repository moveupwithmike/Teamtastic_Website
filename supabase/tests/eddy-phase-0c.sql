-- Run with psql -X -v ON_ERROR_STOP=1 -f this-file.sql in an EMPTY disposable PG15+ database.
-- These are synthetic fixtures. The transaction is rolled back even on success.
begin isolation level serializable;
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
create schema automation;
create schema cron;
alter table bookings add column ends_at timestamptz,add column name text,add column updated_at timestamptz,
  add column cancelled_at timestamptz,add column rescheduled_to_id uuid;
alter table deals alter column id set default gen_random_uuid(), alter column created_at set default now(),
  add column metadata jsonb default '{}',add column stage_source text,add column stage_source_id text,
  add column lost_at timestamptz,add column lost_reason text,add column package_name text,
  add column budget_amount numeric,add column expected_value numeric,add column call_notes text,
  add column updated_at timestamptz,add column decision_date date;
alter table prospects add column email_normalized text;
alter table leads add column lead_source text,add column preferred_event_date date,add column alternate_event_date date,
  add column unsubscribed bool,add column company text,add column name text,add column event_timezone text,
  add column preferred_time text,add column team_size text,add column budget_range text,add column package_interest text,
  add column decision_timeline text,add column email_normalized text;
alter table tasks alter column id set default gen_random_uuid(),alter column status set default 'open',
  alter column created_at set default now(),add column updated_at timestamptz default now(),add column event_id uuid,
  add column fingerprint text,add column assigned_to text default 'michael';
create unique index task_fp on tasks(fingerprint) where fingerprint is not null;
alter table messages add column direction text,add column sent_at timestamptz,add column received_at timestamptz,
  add column message_type text;
alter table system_config add column incident_monitor_agent_log_cursor bigint default 0;
insert into system_config(id) values(true);
alter table stripe_events add column lifecycle_status text,add column alert_status text,add column lifecycle_processed_at timestamptz,
  add column product_key text,add column lifecycle_error text,add column alert_error text;
create table suppression_list(email_normalized text);
create table agent_log(id bigserial,agent_name text,action text,outcome text,error text,prospect_id uuid,decision jsonb);
create table holiday_sla_escalation_runs(warnings_15m int,breaches_30m int,deposits_unhandled int,december_unresolved int,
  followups_overdue int,resolved int,result jsonb);
create table daily_reports(report_date date,summary jsonb,updated_at timestamptz);
create table production_incidents(id uuid default gen_random_uuid(),fingerprint text unique,category text,severity text,
  title text,description text,source_type text,source_id text,prospect_id uuid,lead_id uuid,metadata jsonb default '{}',
  status text default 'open',occurrences int default 1,first_seen_at timestamptz default now(),last_seen_at timestamptz default now(),
  updated_at timestamptz default now(),resolved_at timestamptz,resolution text,owner text,acknowledged_at timestamptz);
create table production_incident_updates(incident_id uuid,update_type text,note text check(note <> 'reject'),actor text,
  created_at timestamptz default now(),metadata jsonb);
create table live_event_metrics(id bigserial,event_id uuid,metric_name text,observed_at timestamptz);
create table cron.job(jobid bigint,jobname text);
create table cron.job_run_details(jobid bigint,runid bigint,status text,start_time timestamptz,end_time timestamptz);
create table notification_deliveries(status text,updated_at timestamptz,id uuid);
create table payment_requests(status text);
create table conversion_health_runs(id uuid,started_at timestamptz,status text,checks_failed int,error text);

-- Existing incident upsert and task trigger are prerequisites for the review RPC.
CREATE OR REPLACE FUNCTION automation.upsert_incident(p_fingerprint text, p_category text, p_severity text, p_title text, p_description text, p_source_type text, p_source_id text, p_prospect_id uuid DEFAULT NULL::uuid, p_lead_id uuid DEFAULT NULL::uuid, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$declare v_id uuid;v_was_resolved boolean;begin
  select id,status='resolved' into v_id,v_was_resolved from public.production_incidents where fingerprint=p_fingerprint for update;
  if v_id is null then insert into public.production_incidents(fingerprint,category,severity,title,description,source_type,source_id,prospect_id,lead_id,metadata) values(p_fingerprint,p_category,p_severity,p_title,p_description,p_source_type,p_source_id,p_prospect_id,p_lead_id,p_metadata) returning id into v_id;insert into public.production_incident_updates(incident_id,update_type,note,actor,metadata) values(v_id,'detected',p_description,'incident-monitor',p_metadata);
  else update public.production_incidents set severity=p_severity,title=p_title,description=p_description,metadata=metadata||p_metadata,occurrences=occurrences+1,last_seen_at=now(),status=case when status='resolved' then 'open' else status end,resolved_at=case when status='resolved' then null else resolved_at end,resolution=case when status='resolved' then null else resolution end,updated_at=now() where id=v_id;if v_was_resolved then insert into public.production_incident_updates(incident_id,update_type,note,actor) values(v_id,'reopened','The failure condition recurred.','incident-monitor');end if;end if;return v_id;end;$function$;
CREATE OR REPLACE FUNCTION automation.sync_website_incident_task()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.status='resolved' and old.status is distinct from 'resolved' then
    update public.tasks set status='completed',updated_at=now()
    where source='production_incident' and fingerprint='incident:task:'||new.id and status in ('open','in_progress');
  elsif new.status='open' and old.status='resolved' then
    update public.tasks set status='open',due_at=now(),updated_at=now()
    where source='production_incident' and fingerprint='incident:task:'||new.id and status in ('completed','cancelled');
  end if;
  return new;
end $function$;
create trigger incident_sync after update of status on production_incidents
for each row execute function automation.sync_website_incident_task();

-- Model the default production classification and explicit exclusions.
create function classify_fixture() returns trigger language plpgsql as $$
begin
  insert into public.production_record_classification_status values(tg_argv[0],new.id,'production',now());
  return new;
end $$;
do $$ declare n text; begin
  foreach n in array array['lead','task','prospect','deal','booking'] loop
    execute format('create trigger classify after insert on %I for each row execute function classify_fixture(%L)',n||'s',n);
  end loop;
end $$;
\ir ../migrations/20261231062811_eddy_verified_sales_reporting.sql
\ir ../migrations/20261231123631_eddy_phase_0c_task_lifecycle.sql
\ir ../migrations/20261231123632_eddy_phase_0c_incident_evidence.sql
\ir ../review/eddy-phase-0c-cleanup.sql
create trigger holiday after insert or update of prospect_id on leads for each row execute function automation.prepare_holiday_lead_sla();
do $$
declare
  buyer uuid:=gen_random_uuid(); archive uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  book uuid:=gen_random_uuid(); old_book uuid:=gen_random_uuid(); form uuid:=gen_random_uuid();
  old_form uuid:=gen_random_uuid(); escalation uuid; manifest jsonb; token uuid;
  incident production_incidents%rowtype; session_id uuid:=gen_random_uuid(); result jsonb;
begin
  if has_table_privilege('anon','eddy_pending_call_outcomes','select')
     or has_function_privilege('authenticated','public.eddy_complete_sla_task(uuid)','execute')
     or has_function_privilege('anon','public.eddy_record_incident_review(uuid,timestamptz,text,text,text,text)','execute')
     or has_table_privilege('service_role','automation.eddy_task_cancellations','update')
     then raise exception 'Unsafe grants'; end if;

  insert into prospects(id,status,created_at) values (buyer,'new',now()),(archive,'previous_inquiry',now()),(other,'new',now());
  insert into bookings(id,prospect_id,status,ends_at,name,created_at) values
    (book,buyer,'confirmed',now()-interval '1 hour','Current',now()),
    (old_book,archive,'confirmed',now()-interval '1 day','Archived',now()),
    (gen_random_uuid(),buyer,'confirmed',now()-interval '1 day','Orphan',now());
  insert into deals(prospect_id,stage,outcome,primary_booking_id,metadata) values
    (buyer,'call_booked','open',book,'{}'),
    (archive,'previous_inquiry','previous_inquiry',old_book,'{"inquiry_review":{"outreach_approved":false}}');
  perform automation.prepare_post_call_tasks();
  perform automation.prepare_post_call_tasks();
  if (select count(*) from tasks)<>1 or (public.apply_post_call_outcome(old_book,'no_show')->>'updated')::bool
    or (select count(*) from deals)<>2 then raise exception 'Archived or duplicate call'; end if;
  update bookings set rescheduled_to_id=gen_random_uuid() where id=book;
  if (public.apply_post_call_outcome(book,'qualified')->>'updated')::bool then raise exception 'Rescheduled'; end if;
  update bookings set rescheduled_to_id=null where id=book;
  result:=public.apply_post_call_outcome(book,'follow_up');
  if not (result->>'updated')::bool then raise exception 'Valid outcome rejected %',result; end if;
  result:=public.apply_post_call_outcome(book,'qualified');
  if (result->>'updated')::bool or exists(select from tasks where status='open') then raise exception 'Invalid outcome transition'; end if;

  insert into leads(id,prospect_id,name,lead_source,preferred_event_date,created_at,status) values
    (old_form,archive,'Archived','holiday_party_money_page',current_date+1,now(),'previous_inquiry'),
    (gen_random_uuid(),buyer,'Advanced','holiday_party_money_page',current_date+3,now(),'new'),
    (gen_random_uuid(),other,'Expired','holiday_party_money_page',current_date-1,now(),'new'),
    (form,other,'Current','holiday_party_money_page',current_date+2,now()-interval '16 minutes','new');
  update leads set prospect_id=prospect_id where id=form;
  if (select count(*) from deals)<>3 or (select count(*) from tasks where fingerprint like 'holiday:followup:%')<>1
    or (select count(*) from tasks where fingerprint like 'holiday:speed-to-lead:%')<>1
    then raise exception 'Holiday eligibility or duplicate'; end if;
  perform automation.refresh_holiday_sla_tasks();
  perform automation.refresh_holiday_sla_tasks();
  perform automation.escalate_holiday_sla();
  result:=automation.escalate_holiday_sla();
  select id into strict escalation from tasks where fingerprint='holiday:speed-to-lead:'||form and source='holiday_sla_escalation';
  if (result->>'warnings_15m')::int<>0 then raise exception 'Repeated warning'; end if;
  update leads set created_at=now()-interval '31 minutes' where id=form;
  perform automation.escalate_holiday_sla();
  result:=automation.escalate_holiday_sla();
  if (result->>'breaches_30m')::int<>0 or not exists(select from tasks where id=escalation and priority='urgent')
    or exists(select from tasks where fingerprint like 'holiday:escalation:%') then raise exception 'Repeated breach'; end if;
  insert into messages(prospect_id,direction,created_at) values(other,'inbound',now());
  perform automation.escalate_holiday_sla();
  if exists(select from tasks where fingerprint like 'holiday:followup:%' and status='open')
    or not (public.eddy_complete_sla_task(escalation)->>'updated')::bool
    or (public.eddy_complete_sla_task(escalation)->>'updated')::bool then raise exception 'Reply or repeated completion'; end if;
  update deals set decision_date=current_date-1 where prospect_id=other;
  perform automation.escalate_holiday_sla();
  if exists(select from tasks where prospect_id=other and status='open') then raise exception 'Expired work'; end if;

  -- A verified, paid obligation still needs one review after the decision date.
  insert into stripe_events(id,lead_id,product_key,livemode,payment_status)
    select gen_random_uuid(),form,'hosted_event_deposit',live,'paid' from (values(true),(false)) flags(live);
  insert into deal_payments(id,deal_id,stripe_event_id,amount,payment_kind,paid_at)
    select gen_random_uuid(),d.id,s.id,100,'deposit',now() from deals d cross join stripe_events s where d.prospect_id=other;
  perform automation.escalate_holiday_sla();
  perform automation.escalate_holiday_sla();
  if (select count(*) from tasks where fingerprint like 'holiday:escalation:deposit:%' and status='open')<>1
    then raise exception 'Live deposit review missing or repeated'; end if;
  insert into tasks(prospect_id,source,status) values(other,'phase4_paid_conversion','completed');
  perform automation.escalate_holiday_sla();
  if exists(select from tasks where fingerprint like 'holiday:escalation:deposit:%' and status='open')
    then raise exception 'Handled deposit still open'; end if;

  insert into tasks(prospect_id,source,fingerprint,due_at) values
    (archive,'office_post_call','office:post-call:'||old_book,now()-interval '1 day'),
    (archive,'inbound_lead:'||old_form,'inbound-lead-review:'||old_form,now()-interval '1 day'),
    (archive,'manual','manual',now()-interval '2 days');
  update production_record_classification_status set classification='previous_inquiry'
    where record_id in(archive,old_book,old_form) or record_id in (select id from deals where prospect_id=archive) or record_id in (select id from tasks where prospect_id=archive);
  select jsonb_agg(to_jsonb(e)) into manifest from pg_temp.eligible_eddy_tasks e;
  if jsonb_array_length(manifest) is distinct from 2 then raise exception 'Unexpected preview'; end if;
  begin
    update tasks set title='Changed' where fingerprint='office:post-call:'||old_book;
    perform pg_temp.cancel_reviewed_tasks(manifest);
    raise exception 'Stale batch accepted';
  exception when raise_exception then if sqlerrm<>'Reviewed tasks have changed' then raise; end if; end;
  begin
    insert into leads(id,prospect_id,created_at) values(gen_random_uuid(),archive,now());
    perform pg_temp.cancel_reviewed_tasks(manifest);
    raise exception 'Mixed lineage accepted';
  exception when raise_exception then if sqlerrm<>'Reviewed tasks have changed' then raise; end if; end;
  token:=pg_temp.cancel_reviewed_tasks(manifest);
  if (select count(*) from tasks where prospect_id=archive and status='cancelled')<>2
    or not exists(select from tasks where fingerprint='manual' and status='open') then raise exception 'Batch scope'; end if;
  begin
    update tasks set title='Changed' where fingerprint='office:post-call:'||old_book;
    perform pg_temp.restore_reviewed_tasks(token);
    raise exception 'Stale undo accepted';
  exception when raise_exception then if sqlerrm<>'Cancelled tasks have changed' then raise; end if; end;
  if pg_temp.restore_reviewed_tasks(token)<>2 then raise exception 'Undo failed'; end if;
  if (select count(*) from tasks where prospect_id=archive and status='open')<>3 then raise exception 'Undo incomplete'; end if;

  begin
    perform eddy_record_incident_review(gen_random_uuid(),now(),'resolved','operator','missing','operator');
    raise exception 'Missing incident accepted';
  exception when no_data_found then null; end;
  insert into cron.job values(1,'sample');
  insert into cron.job_run_details values(1,1,'failed',now()-interval '1 hour',now()-interval '59 minutes');
  perform automation.collect_production_incidents();
  insert into cron.job_run_details values(1,2,'succeeded',now()-interval '20 minutes',now()-interval '19 minutes');
  perform automation.collect_production_incidents();
  select * into strict incident from production_incidents where fingerprint='cron:1';
  if incident.status<>'open' or incident.occurrences<>1 or incident.metadata->>'scheduler_recovered_at' is null
    then raise exception 'Repeated run or premature resolution'; end if;
  begin
    perform eddy_record_incident_review(incident.id,incident.updated_at-interval '1 minute','resolved','operator','stale','operator');
    raise exception 'Stale incident review accepted';
  exception when raise_exception then if sqlerrm<>'Incident changed. Reload before reviewing.' then raise; end if; end;
  begin
    perform eddy_record_incident_review(incident.id,incident.updated_at,'resolved','operator','reject','operator');
    raise exception 'Note failure was swallowed';
  exception when check_violation then null; end;
  if exists(select from tasks where source='production_incident' and status<>'open') then raise exception 'Non-atomic review'; end if;
  perform eddy_record_incident_review(incident.id,incident.updated_at,'resolved','operator','verified','operator');
  perform automation.collect_production_incidents();
  if not exists(select from tasks where source='production_incident' and status='completed') then raise exception 'Reopened from old poll'; end if;
  insert into cron.job_run_details values(1,3,'failed',now(),clock_timestamp());
  perform automation.collect_production_incidents();
  perform automation.collect_production_incidents();
  if (select count(*) from tasks where source='production_incident')<>1
    or not exists(select from tasks where source='production_incident' and status='open')
    or not exists(select from production_incidents where occurrences=2 and metadata->>'scheduler_recovered_at' is null)
    then raise exception 'Reopen mismatch'; end if;

  insert into live_event_metrics(event_id,metric_name,observed_at)
    select session_id,'realtime_reconnect_exhausted',now() from generate_series(1,3);
  perform automation.collect_live_event_incidents();
  perform automation.collect_live_event_incidents();
  insert into live_event_metrics(event_id,metric_name,observed_at) values(session_id,'realtime_reconnect_exhausted',now());
  perform automation.collect_live_event_incidents();
  if not exists(select from production_incidents where category='live_event' and occurrences=2) then raise exception 'Metric counted twice'; end if;
  if exists(select from messages where direction='outbound') or exists(select from outreach_drafts) then raise exception 'Outreach'; end if;
end $$;
rollback;
