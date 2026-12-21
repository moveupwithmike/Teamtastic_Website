-- Independent fictional PostgreSQL only. No hosted schema or migration replay.
create schema automation;
create table public.system_config(id boolean primary key,master_enabled boolean default false,prospecting_enabled boolean default false,
 outbound_mode text default 'off',outbound_auto_paused boolean default false,prospecting_from_email text,
 sequence_followups_enabled boolean default false,active_sales_campaign_id uuid,nurture_enabled boolean default false,
 inbound_auto_reply_enabled boolean default false,booking_email_enabled boolean default false,proposal_email_enabled boolean default false,
 internal_notifications_enabled boolean default false,daily_inbound_cap integer default 10,daily_nurture_cap integer default 10,
 daily_prospecting_cap integer default 10,daily_booking_email_cap integer default 10,daily_proposal_cap integer default 10);
insert into public.system_config(id) values(true);
create table public.prospects(id uuid primary key,full_name text,email text,email_normalized text generated always as(lower(btrim(email)))stored,
 company_id uuid,status text default 'new',last_outbound_at timestamptz,last_inbound_at timestamptz,updated_at timestamptz default now());
create table public.eddie_campaigns(id uuid primary key,research_status text,approved_at timestamptz);
create table public.final_production_certifications(status text);
create table public.production_record_classification_status(record_type text,record_id uuid,classification text);
create table public.sequences(id uuid primary key,name text);
create table public.sequence_steps(sequence_id uuid,step_number integer,delay_minutes integer,status text);
create table public.sequence_enrollments(id uuid primary key default gen_random_uuid(),sequence_id uuid,prospect_id uuid,status text,
 current_step integer,next_action_at timestamptz,stopped_reason text,updated_at timestamptz default now(),unique(sequence_id,prospect_id));
create table public.outreach_drafts(id uuid primary key,prospect_id uuid,subject text,body_text text,status text,
 campaign_id uuid,approved_at timestamptz,approved_by text,approval_notes text,send_error text,sent_at timestamptz,
 provider_message_id text,sequence_enrollment_id uuid,sequence_step integer,updated_at timestamptz default now());
create table public.suppression_list(email text,email_normalized text generated always as(lower(btrim(email)))stored unique,
 reason text,source text,provider_event_id text);
create table public.messages(id uuid primary key default gen_random_uuid(),prospect_id uuid,sequence_enrollment_id uuid,
 direction text,message_type text,provider text,provider_message_id text,from_address text,to_addresses text[],
 subject text,body_text text,body_html text,status text,sent_at timestamptz,received_at timestamptz,
 classification text,created_at timestamptz default now());
create table public.tasks(id uuid default gen_random_uuid(),prospect_id uuid,title text,description text,priority text,source text,
 fingerprint text,due_at timestamptz,status text default 'open',assigned_to text,updated_at timestamptz default now());
create unique index tasks_fingerprint on public.tasks(fingerprint) where fingerprint is not null;
create table public.leads(id uuid primary key,email text,email_normalized text,prospect_id uuid,unsubscribed boolean default false,updated_at timestamptz default now());
create table public.notification_deliveries(lead_id uuid,notification_type text,status text,provider_message_id text,attempts integer,last_error text,
 updated_at timestamptz default now(),unique(lead_id,notification_type));
create table public.proposals(provider_message_id text);
create table public.bookings(prospect_id uuid,status text,hold_expires_at timestamptz);
create table public.sales_response_drafts(provider_message_id text);
create table public.agent_log(agent_name text,action text,outcome text,prospect_id uuid,decision jsonb);
create table public.email_send_counters(send_date date,message_type text,reserved_count integer default 0,sent_count integer default 0,
 failed_count integer default 0,updated_at timestamptz default now(),primary key(send_date,message_type));
grant usage on schema public,automation to service_role;
grant select,insert,update,delete on all tables in schema public to service_role;
