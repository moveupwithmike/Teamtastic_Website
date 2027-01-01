-- Local empty database only. Base tables shared with verified reporting tests.
begin isolation level serializable;
\ir eddy-reporting.sql
alter role service_role bypassrls;
create schema automation;
grant usage on schema automation to service_role;
alter table public.prospects add email text, add email_normalized text, add metadata jsonb;
alter table public.leads add email_normalized text, add unsubscribed boolean;
alter table public.deals add event_id uuid, add no_show bool default false, add refund_status text default 'none',
  add amount_refunded numeric default 0, add cancelled_at timestamptz, add lost_at timestamptz,
  add lost_reason text, add metadata jsonb;
alter table public.bookings add email_normalized text, add hold_expires_at timestamptz, add starts_at timestamptz, add confirmed_at timestamptz;
-- Sales brief columns must exist before the Phase 0B views expand SELECT *.
alter table public.prospects add full_name text, add company_id uuid, add updated_at timestamptz, add job_title text;
alter table public.leads add company text, add occasion text, add package_interest text,
  add lead_source text, add team_size text, add event_timezone text, add preferred_event_date date, add alternate_event_date date;
alter table public.deals add package_name text, add decision_date date, add updated_at timestamptz;
alter table public.messages add direction text, add sent_at timestamptz, add received_at timestamptz,
  add classification_confidence numeric, add message_type text;
alter table public.tasks add event_id uuid, add fingerprint text;
alter table public.bookings add ends_at timestamptz, add cancelled_at timestamptz, add rescheduled_to_id uuid;
alter table public.proposals add recipient_email text, add provider_message_id text, add sent_at timestamptz, add expires_on date;
alter table public.sales_response_drafts add updated_at timestamptz, add recipient_email text;
alter table public.system_config add outbound_mode text default 'off',
  add sequence_followups_enabled boolean default false, add warm_relationship_signals_enabled boolean default false;
insert into public.system_config(id,sales_reporting_since) values (true,now()-interval '2 years');
\ir ../../migrations/20261231015057_separate_eddy_incidents_and_private_contact_review.sql
\ir ../../migrations/20261231023958_eddy_previously_hosted_review.sql
\ir ../../migrations/20261231062811_eddy_verified_sales_reporting.sql

create table public.clients(id uuid primary key,primary_prospect_id uuid,status text default 'active',metadata jsonb);
create table public.client_contacts(id uuid primary key,client_id uuid,email text,portal_role text,created_at timestamptz default now());
create table public.events(id uuid primary key,status text,client_id uuid,scheduled_start_time timestamptz,
  started_at timestamptz,event_timezone text,
  created_at timestamptz default now(),completed_at timestamptz,contact_email text,cancelled_at timestamptz,
  no_show_at timestamptz,title text,lifecycle_metadata jsonb,settings jsonb,archived_at timestamptz);
create table public.rebooking_eligibilities(id uuid primary key default gen_random_uuid(),client_id uuid,client_contact_id uuid,
  completed_event_id uuid,completed_deal_id uuid,eligible_at timestamptz,status text default 'pending',
  skip_reason text,updated_at timestamptz default now());
alter table public.rebooking_eligibilities enable row level security;
create table public.sequences(id uuid primary key,name text,status text,created_at timestamptz default now());
insert into public.sequences values(gen_random_uuid(),'Client rebooking — 90 day','active',now());
create table public.sequence_enrollments(sequence_id uuid,prospect_id uuid,status text,current_step int,next_action_at timestamptz);
alter table public.deals add CHECK ((outcome = ANY (ARRAY['open'::text, 'won'::text, 'lost'::text, 'previous_inquiry'::text])));
alter table public.deals add CHECK ((stage = ANY (ARRAY['new_lead'::text, 'qualified'::text, 'call_booked'::text, 'call_completed'::text, 'proposal_needed'::text, 'proposal_sent'::text, 'decision_pending'::text, 'deposit_paid'::text, 'event_scheduled'::text, 'completed'::text, 'rebooking'::text, 'closed_lost'::text, 'cancelled'::text, 'previous_inquiry'::text])));
alter table public.deals add CHECK ((((stage = 'previous_inquiry'::text) = (outcome = 'previous_inquiry'::text)) AND ((outcome <> 'previous_inquiry'::text) OR ((won_at IS NULL) AND (lost_at IS NULL) AND (next_action IS NULL) AND (next_action_due_at IS NULL)))));
alter table public.deals add CHECK (((outcome <> 'won'::text) OR (won_at IS NOT NULL)));
alter table public.deals add CHECK (((outcome <> 'lost'::text) OR ((lost_at IS NOT NULL) AND (NULLIF(TRIM(BOTH FROM lost_reason), ''::text) IS NOT NULL))));
alter table public.deals add CHECK (((stage <> 'closed_lost'::text) OR (outcome = 'lost'::text)));
create table public.suppression_list(email_normalized text);
CREATE UNIQUE INDEX deals_primary_booking_id_key ON public.deals USING btree (primary_booking_id);
CREATE UNIQUE INDEX deals_one_open_per_prospect_idx ON public.deals USING btree (prospect_id) WHERE ((prospect_id IS NOT NULL) AND (outcome = 'open'::text));
CREATE UNIQUE INDEX rebooking_eligibilities_completed_event_id_key ON public.rebooking_eligibilities USING btree (completed_event_id);
CREATE UNIQUE INDEX sequence_enrollments_sequence_id_prospect_id_key ON public.sequence_enrollments USING btree (sequence_id, prospect_id);
grant select on all tables in schema public to service_role;
grant insert on public.rebooking_eligibilities to service_role;
grant update on public.events to service_role;
\ir eddy-rebooking-baseline.sql
revoke execute on function automation.on_client_event_completed(),automation.process_rebooking_eligibilities(integer)
  from public,anon,authenticated,service_role;
create trigger events_client_completion_crm after insert or update of status on public.events
  for each row execute function automation.on_client_event_completed();
\ir ../../migrations/20261231140349_eddy_phase_0d_rebooking_review.sql
