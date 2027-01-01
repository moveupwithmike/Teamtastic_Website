-- Synthetic relations in a disposable local database. No live data, network or migrations.
begin;
create schema eddy_review;
create schema automation;
create table eddy_review.historical_contacts(work_email text,contact_name text,company_label text);
create table eddy_sales_deals(id int, prospect_id int, company_id int, outcome text, stage text,
  cancelled_at timestamptz,no_show boolean,metadata jsonb,event_id int,client_id int,primary_booking_id int,
  created_at timestamptz,refund_status text,amount_refunded numeric,decision_date date);
create table eddy_sales_prospects(id int,first_name text,email_normalized text,full_name text);
create table eddy_signal_prospects(id int);
create table companies(id int,name text);
create table events(id int,client_id int,scheduled_start_time timestamptz,event_timezone text,attendee_count int,
  cancelled_at timestamptz,archived_at timestamptz,no_show_at timestamptz,completed_at timestamptz,host_id int);
create table event_capacity_hosts(id int,user_id int,active boolean);
create table proposals(id int,deal_id int,prospect_id int,created_at timestamptz,updated_at timestamptz,status text,
  recipient_email text,sent_at timestamptz,expires_on date,package_name text,approved_at timestamptz,
  approved_by text,provider_message_id text,currency text,price numeric);
create view eddy_sales_proposals as select * from proposals;
create table eddy_sales_payments(id int,deal_id int,prospect_id int,amount numeric,currency text,payment_kind text,paid_at timestamptz);
create table deal_payments(id int,deal_id int,stripe_event_id int);
create table stripe_events(id int,lead_id int,submission_id int,payment_request_id int,stripe_payment_intent_id text,livemode boolean,payment_status text);
create table payment_requests(id int,deal_id int,proposal_id int,lead_id int,payment_kind text,status text,amount_due_now_cents int,
  currency text,quoted_total_cents int,pricing_inputs jsonb,expires_at timestamptz,created_at timestamptz);
create table refunds(stripe_event_id int,stripe_payment_intent_id text);
create table eddy_sales_leads(id int,prospect_id int,email_normalized text,event_timezone text,submission_id int);
create table mailbox_sync_state(provider text,status text,last_synced_at timestamptz);
create table eddy_sales_messages(prospect_id int,direction text,received_at timestamptz,created_at timestamptz);
create table eddy_sales_bookings(id int,lead_id int);
create table event_capacity_holds(id int,deal_id int,event_id int,lead_id int,prospect_id int,starts_at timestamptz,
  ends_at timestamptz,status text,expires_at timestamptz,host_id int);

insert into eddy_sales_prospects values(1,'Alex','private@example.invalid','Alex Sample'),(2,'Other','prior@example.invalid','Other Example');
insert into eddy_signal_prospects values(1),(2);
insert into eddy_review.historical_contacts values(' Prior@Example.invalid ',null,null);
insert into companies values(2,'Sample Studio');
insert into eddy_sales_deals
  select n,case when n=2 then 2 else 1 end,2,'open',case when n=4 then 'previous_inquiry' else 'qualified' end,
    null,n=5,case when n=3 then '{"synthetic_test":true}'::jsonb else '{}'::jsonb end,3,4,null,now()-interval '3 days','none',0,null
  from generate_series(1,5) n;
insert into events values(3,4,now()+interval '10 days','UTC',24,null,null,null,null,21);
insert into event_capacity_hosts values(20,21,true);
insert into eddy_sales_leads values(5,1,'private@example.invalid','UTC',6);
insert into mailbox_sync_state values('gmail','healthy',now());
insert into event_capacity_holds values(7,1,3,5,1,now()+interval '10 days',now()+interval '10 days 1 hour','tentative',now()+interval '1 day',20);
insert into proposals values(8,1,1,now()-interval '1 day',now(),'sent','private@example.invalid',now(),current_date+2,
  'Sample',now()-interval '1 hour','owner@example.invalid','secret-token','usd',1200);
insert into payment_requests values(9,1,8,5,'deposit','active',30000,'usd',120000,
  '{"package_name":"Sample","duration_minutes":60}',(current_date+2+time '23:59:59.999') at time zone 'UTC',now()-interval '2 hours');
