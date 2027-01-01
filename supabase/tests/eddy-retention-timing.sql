\ir fixtures/eddy-retention.sql
\ir ../migrations/20270101023500_eddy_retention_timing.sql

do $$
begin
  if exists(select from (values('anon'),('authenticated')) t(r)
      where has_function_privilege(r,'public.get_eddy_retention_timing()','execute')
         or has_function_privilege(r,'public.get_eddy_inquiry_timing()','execute')
         or has_table_privilege(r,'automation.eddy_retention_timing_sources','select')
         or has_table_privilege(r,'automation.eddy_retention_timing_holds','select'))
    or exists(select from pg_proc where proname in ('get_eddy_retention_timing','get_eddy_inquiry_timing')
              and (prosecdef or provolatile<>'s'))
    or has_table_privilege('service_role','automation.eddy_rebooking_review_queue','select')
    or has_table_privilege('service_role','private.operations_issues','select')
    then raise exception 'Unexpected timing permission'; end if;
end $$;

create function pg_temp.timing(expected jsonb,archive bool default false) returns void language plpgsql as $$
declare data jsonb;
begin
  set local role service_role;
  data:=case when archive then public.get_eddy_inquiry_timing() else public.get_eddy_retention_timing() end;
  reset role;
  if (data->'rows' @> expected) is not true or (data->>'total')::int is distinct from jsonb_array_length(expected)
    or jsonb_array_length(data->'rows') is distinct from jsonb_array_length(expected)
    or data::text ~ '(@|private-note|email|prospect_id|outreach_approved|lead_key)'
    then raise exception 'Expected %, received %',expected,data; end if;
end $$;
select pg_temp.timing('[]');
select pg_temp.timing('[]',true);
select pg_temp.sale(110,kind) from unnest(array['qa','previous','testpayment','mismatch','cancelled','missing','ambiguous']) kind;
insert into rebooking_eligibilities(completed_event_id,eligible_at) values(gen_random_uuid(),now());
select pg_temp.timing('[]');
savepoint empty;
select pg_temp.sale(89) as e \gset
select pg_temp.timing('[{"kind":"customer","hold":null,"ready":null}]');
rollback to empty;
select pg_temp.sale(100) as e \gset
select id as d,prospect_id as p,client_id as c from deals where event_id=:'e' \gset
update events set event_timezone='America/Toronto',started_at=completed_at-interval '1 hour' where id=:'e';
select pg_temp.timing('[{"hold":"processor"}]');
select automation.process_rebooking_eligibilities();
select pg_temp.timing('[{"hold":null,"events":[{"category":"general","zone":"America/Toronto"}]}]');
savepoint customer;
insert into private.operations_issues values(:'e','open');
select pg_temp.timing('[{"hold":"concern"}]');
rollback to customer;
insert into messages(prospect_id,direction,classification) values(:'p','inbound','not_now');
select pg_temp.timing('[{"hold":"contact"}]');
rollback to customer;
update rebooking_eligibilities set eddy_review_revision='wrong' where completed_event_id=:'e';
select pg_temp.timing('[{"hold":"evidence"}]');
rollback to customer;
update deals set amount_refunded=1 where id=:'d';
select pg_temp.timing('[{"hold":"payment"}]');
rollback to customer;
insert into leads(id,prospect_id,created_at,audience_type,lead_source,occasion,team_size)
  values(gen_random_uuid(),:'p',now()-interval '130 days','corporate','large_holiday_event_page','holiday','100-150')
  returning id as l \gset
insert into production_record_classification_status(record_type,record_id,classification) values('lead',:'l','production');
-- A shared prospect without a deal or receipt link proves nothing.
select pg_temp.timing('[{"events":[{"category":"general","requested":null}]}]');
update stripe_events set lead_id=:'l' where id in(select stripe_event_id from deal_payments where deal_id=:'d');
select pg_temp.timing('[{"events":[{"category":"largeHoliday"}]}]');
update leads set occasion='birthday' where id=:'l';
select pg_temp.timing('[{"hold":"conflict"}]');
update leads set audience_type='family',lead_source='family',occasion='birthday' where id=:'l';
select pg_temp.timing('[{"events":[{"category":"general"}]}]');
update leads set occasion='reunion' where id=:'l';
select pg_temp.timing('[{"events":[{"category":"reunion"}]}]');
update deals set metadata=jsonb_build_object('lead_id',gen_random_uuid()) where id=:'d';
select pg_temp.timing('[{"hold":"conflict"}]');
rollback to customer;

-- A later paid delivery supersedes the original eligibility but retains
-- the verified observation for cadence. A stale receipt removes it again.
select gen_random_uuid() as e2,gen_random_uuid() as d2,gen_random_uuid() as s2 \gset
insert into deals(id,client_id,prospect_id,event_id,stage,outcome,created_at,won_at)
  values(:'d2',:'c',:'p',:'e2','event_scheduled','won',now()-interval '12 days',now()-interval '10 days');
insert into production_record_classification_status(record_type,record_id,classification) values('deal',:'d2','production');
insert into stripe_events(id,livemode,payment_status) values(:'s2',true,'paid');
insert into deal_payments(id,deal_id,stripe_event_id,amount,paid_at)
  values(gen_random_uuid(),:'d2',:'s2',200,now()-interval '10 days');
update events set created_at=completed_at-interval '10 days' where id=:'e';
insert into events(id,client_id,event_timezone,status,completed_at)
  values(:'e2',:'c','UTC','completed',now()-interval '9 days');
select pg_temp.timing('[{"hold":"activity"},{"hold":null,"events":[{"zone":"UTC"},{"zone":"America/Toronto"}]}]');
update deal_payments set amount=1 where deal_id=:'d';
do $$begin
  if exists(select from automation.eddy_retention_timing_sources where event_timezone='America/Toronto')
    then raise exception 'Stale evidence contributed to history'; end if;
end $$;
rollback to empty;

insert into prospects(id,status,email,email_normalized,created_at)
  values(gen_random_uuid(),'qualified','loss@example.invalid','loss@example.invalid',now()-interval '200 days')
  returning id as person \gset
insert into deals(id,prospect_id,stage,outcome,lost_at,lost_reason,created_at)
  values(gen_random_uuid(),:'person','closed_lost','lost',now()-interval '100 days','Budget',now()-interval '180 days')
  returning id as loss \gset
insert into production_record_classification_status(record_type,record_id,classification)
  values ('prospect',:'person','production'),('deal',:'loss','production');
select pg_temp.timing('[{"kind":"lost","hold":null}]');
update system_config set closed_lost_reactivation_days=14;
do $$begin
  if (select due-lost from automation.eddy_retention_timing_holds) is distinct from interval '2160 hours'
    then raise exception '90-day minimum bypassed'; end if;
end $$;
update system_config set closed_lost_reactivation_days=120;
update deals set next_action_due_at=now()+interval '60 days' where id=:'loss';
do $$begin
  if (select due from automation.eddy_retention_timing_holds) is distinct from now()+interval '60 days'
    then raise exception 'Later date ignored'; end if;
end $$;
update deals set next_action='Do not email' where id=:'loss';
select pg_temp.timing('[{"hold":"deferred"}]');
update deals set next_action=null,lost_reason='Postponed until next winter' where id=:'loss';
select pg_temp.timing('[{"hold":"deferred"}]');
update deals set lost_reason='Declined' where id=:'loss';
select pg_temp.timing('[{"hold":"loss"}]');
rollback to empty;

insert into prospects(id,status,email,email_normalized) values(gen_random_uuid(),'previous_inquiry',
  'archive@example.invalid','archive@example.invalid') returning id as person \gset
insert into deals(id,prospect_id,stage,outcome,metadata) values(gen_random_uuid(),:'person','previous_inquiry','previous_inquiry',
  '{"inquiry_review":{"category":"previous_inquiry","outreach_approved":false,"basis":"private-note"}}') returning id as archived \gset
insert into leads(id,status,prospect_id,lead_source,preferred_event_date,event_timezone,created_at)
  select gen_random_uuid(),'previous_inquiry',:'person','holiday_party_money_page','2026-12-15','America/New_York','2026-10-10'
  from generate_series(1,2);
insert into production_record_classification_status(record_type,record_id,classification)
  values ('prospect',:'person','previous_inquiry'),('deal',:'archived','previous_inquiry');
insert into production_record_classification_status(record_type,record_id,classification)
  select 'lead',id,'previous_inquiry' from leads where prospect_id=:'person';
select pg_temp.timing('[]');
select pg_temp.timing('[{"hold":null,"date":"2026-12-15"}]',true);
savepoint archive;
update leads set event_timezone='private-note@example.invalid' where prospect_id=:'person';
select pg_temp.timing('[{"zone":null}]',true);
rollback to archive;
insert into suppression_list values('archive@example.invalid');
select pg_temp.timing('[{"hold":"contact"}]',true);
rollback to archive;
update leads set preferred_event_date='2026-11-10' where id=(select id from leads where prospect_id=:'person' limit 1);
select pg_temp.timing('[{"hold":"conflict"}]',true);
update deals set metadata=jsonb_set(metadata,'{inquiry_review,appointment_declined}','true') where id=:'archived';
select pg_temp.timing('[{"hold":"declined"}]',true);
do $$begin
  if exists(select from tasks) or exists(select from messages) or exists(select from outreach_drafts)
     or exists(select from sequence_enrollments) or exists(select from warm_relationship_signals)
     or exists(select from system_config where outbound_mode<>'off' or warm_relationship_signals_enabled)
     then raise exception 'Unexpected side effects'; end if;
end $$;
rollback;
