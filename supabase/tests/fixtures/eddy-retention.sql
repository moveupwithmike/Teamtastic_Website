-- Disposable regression only. Real baseline views + fictional private game data.
\ir eddy-rebooking.sql
\ir eddy-sale.sql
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
\ir ../../migrations/20260810232120_warm_relationship_signals.sql
\ir ../../migrations/20260810233500_warm_relationship_public_api.sql
\ir ../../migrations/20261130200843_protect_warm_queue_suppression.sql
\ir ../../migrations/20270101015500_eddy_retention_review.sql
