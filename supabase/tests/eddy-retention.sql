-- Disposable regression only. Real baseline views + fictional private game data.
\ir fixtures/eddy-rebooking.sql
\ir fixtures/eddy-sale.sql
create schema private;
create table private.event_rebooking_tasks(event_id uuid,status text);
create table private.operations_issues(event_id uuid,status text);
create table public.production_incidents(deal_id uuid,prospect_id uuid,status text);
create table public.lifecycle_actions(event_id uuid,client_id uuid,prospect_id uuid,status text);
create table public.companies(id uuid primary key,name text);
alter table public.deals add company_id uuid;
grant select on public.companies,public.lifecycle_actions,public.production_incidents to service_role;
alter table public.prospects add primary key(id);
alter table public.deals add primary key(id);
create function automation.touch_updated_at() returns trigger language plpgsql as $$begin return new; end$$;
create schema cron;
create table cron.job(jobname text);
create function cron.schedule(text,text,text) returns int language sql as $$select 0$$;
\ir ../migrations/20260810232120_warm_relationship_signals.sql
\ir ../migrations/20260810233500_warm_relationship_public_api.sql
\ir ../migrations/20261130200843_protect_warm_queue_suppression.sql
\ir ../migrations/20270101015500_eddy_retention_review.sql

do $$
begin
  if exists(select from (values('anon'),('authenticated')) as roles(r)
    where has_function_privilege(r,'public.get_eddy_retention_review()','execute')
       or has_function_privilege(r,'automation.eddy_retention_game_hold(uuid)','execute')
       or has_table_privilege(r,'public.eddy_signal_prospects','select')
       or has_table_privilege(r,'automation.eddy_retention_checks','select'))
    or has_table_privilege('service_role','private.event_rebooking_tasks','select')
    or has_table_privilege('service_role','private.operations_issues','select')
    or has_table_privilege('service_role','automation.eddy_rebooking_review_queue','select')
    or (select prosecdef or provolatile<>'s' from pg_proc where oid='public.get_eddy_retention_review()'::regprocedure)
    then raise exception 'Permission boundary'; end if;
end $$;

create function pg_temp.check_cards(n int,reason text default null) returns void language plpgsql as $$
declare result jsonb;
begin
  set local role service_role;
  result:=public.get_eddy_retention_review();
  reset role;
  if result is null or jsonb_array_length(result->'cards') is distinct from n
    or (reason is not null and not exists(select from jsonb_array_elements(result->'sections') x where x->>'decision'=reason))
    or result::text like '%@%' then raise exception 'Expected % cards and %, got %',n,reason,result; end if;
end $$;

select pg_temp.check_cards(0);
select pg_temp.sale(95,kind) from unnest(array['previous','testpayment','mismatch','qa','ambiguous','missing','cancelled']) kind;
select pg_temp.check_cards(0);
insert into public.rebooking_eligibilities(completed_event_id,eligible_at) values(gen_random_uuid(),now()-interval '2 days');
select pg_temp.check_cards(0,'legacy');
select pg_temp.sale(89);
select pg_temp.check_cards(0,'waiting');
select pg_temp.sale(91) as event \gset
select pg_temp.check_cards(0,'processor');
select automation.process_rebooking_eligibilities();
select pg_temp.check_cards(1,'review');
select prospect_id as person,id as deal from deals where event_id=:'event' \gset
savepoint clean;
insert into private.event_rebooking_tasks values(:'event','open');
select pg_temp.check_cards(0,'concern');
rollback to clean;
insert into private.operations_issues values(:'event','open');
select pg_temp.check_cards(0,'concern');
rollback to clean;
insert into public.production_incidents values(:'deal',null,'open');
select pg_temp.check_cards(0,'concern');
rollback to clean;
insert into public.lifecycle_actions(event_id,status) values(:'event','queued');
select pg_temp.check_cards(0,'activity');
rollback to clean;
insert into public.proposals(prospect_id,status) values(:'person','approved');
select pg_temp.check_cards(0,'activity');
rollback to clean;
insert into public.messages(prospect_id,direction,received_at) values(:'person','inbound',now());
select pg_temp.check_cards(0,'activity');
rollback to clean;
insert into public.bookings(prospect_id,status,hold_expires_at,created_at) values(:'person','held',now()+interval '1 hour',now());
select pg_temp.check_cards(0,'activity');
rollback to clean;
update deals set amount_refunded=1 where id=:'deal';
select pg_temp.check_cards(0,'payment');
rollback to clean;
insert into leads(prospect_id,unsubscribed) values(:'person',true);
select pg_temp.check_cards(0,'contact');
rollback to clean;
insert into messages(prospect_id,direction,classification) values(:'person','inbound','not_now');
select pg_temp.check_cards(0,'contact');
rollback to clean;
update rebooking_eligibilities set eddy_review_revision='old' where completed_event_id=:'event';
select pg_temp.check_cards(0,'evidence');
rollback to clean;
select pg_temp.check_cards(1);
do $$
begin
  if exists(select from tasks) or exists(select from messages) or exists(select from outreach_drafts)
     or exists(select from sequence_enrollments) or exists(select from warm_relationship_signals)
     or exists(select from deals where stage='rebooking') then raise exception 'Unexpected writes'; end if;
end $$;
-- Synthetic loss history. A wait alone is insufficient if there is another
-- conversation, conflicting sale, missed classification or identity hold.
insert into prospects(id,status,full_name,email,email_normalized,created_at)
  values(gen_random_uuid(),'qualified','Example','case@example.invalid','case@example.invalid',now()-interval '180 days')
  returning id as lost_person \gset
insert into deals(id,prospect_id,stage,outcome,lost_at,lost_reason,created_at)
  values(gen_random_uuid(),:'lost_person','closed_lost','lost',now()-interval '90 days','Budget',now()-interval '180 days')
  returning id as loss \gset
insert into production_record_classification_status(record_type,record_id,classification) values
  ('prospect',:'lost_person','production'),('deal',:'loss','production');
select pg_temp.check_cards(2);
savepoint eligible_loss;
update system_config set closed_lost_reactivation_days=120;
select pg_temp.check_cards(1,'waiting');
rollback to eligible_loss;
update deals set lost_reason='Declined future invitations' where id=:'loss';
select pg_temp.check_cards(1,'loss');
rollback to eligible_loss;
insert into deals(id,prospect_id,stage,outcome) values(gen_random_uuid(),:'lost_person','qualified','open');
select pg_temp.check_cards(1,'activity');
rollback to eligible_loss;
insert into tasks(id,prospect_id,status) values(gen_random_uuid(),:'lost_person','open');
select pg_temp.check_cards(1,'activity');
rollback to eligible_loss;
insert into suppression_list values('case@example.invalid');
select pg_temp.check_cards(1,'contact');
rollback to eligible_loss;
insert into prospects(id,email_normalized) values(gen_random_uuid(),'case@example.invalid');
select pg_temp.check_cards(1,'contact');
rollback to eligible_loss;
update production_record_classification_status set classification='test_qa' where record_id=:'loss';
select pg_temp.check_cards(1);
rollback to eligible_loss;

-- No user setting is changed. Temporarily exercise the older writer in this
-- isolated, rolled-back test database, including the scheduled queue path.
do $$
begin
  if (public.queue_closed_lost_reactivations()->>'reason') is distinct from 'warm_relationship_signals_disabled'
    then raise exception 'Disabled switch bypassed'; end if;
end $$;
update system_config set warm_relationship_signals_enabled=true;
update production_record_classification_status set classification='research_seed' where record_id=:'lost_person';
set local role service_role;
do $$
declare p uuid; res jsonb;
begin
  for p in select id from public.prospects where status='previous_inquiry' or email='case@example.invalid' loop
    if exists(select from public.eddy_signal_prospects where id=p) then raise exception 'Excluded person visible'; end if;
    res:=public.record_warm_relationship_signal(p,'promotion','Fictional evidence','test');
    if res->>'reason' is distinct from 'suppressed_or_ineligible_prospect' then raise exception 'Writer not guarded'; end if;
  end loop;
  if (public.queue_closed_lost_reactivations()->>'queued')::int is distinct from 0 then raise exception 'Queued excluded lead'; end if;
end $$;
reset role;
rollback to eligible_loss;
update system_config set warm_relationship_signals_enabled=true;
update deals set lost_at=now()-interval '89 days' where id=:'loss';
set local role service_role;
do $$
declare p uuid; d uuid;
begin
  select id,prospect_id into strict d,p from public.deals where stage='closed_lost';
  if not exists(select from public.eddy_signal_prospects where id=p) then raise exception 'Production prospect missing'; end if;
  if (public.record_warm_relationship_signal(p,'closed_lost_reactivation','Fictional evidence','test',p_deal_id=>d)->>'recorded')::bool is distinct from false
    then raise exception 'Early reactivation'; end if;
  if exists(select from tasks) or exists(select from messages) or exists(select from outreach_drafts)
    or exists(select from sequence_enrollments) or exists(select from warm_relationship_signals) then raise exception 'Writer side effects'; end if;
end $$;
reset role;
rollback;
