-- LOCAL FICTIONAL DATABASE PROOF ONLY. Not a migration or hosted grant package.
-- The harness binds __OWNED_DATABASE__ to its positively verified private DB.
BEGIN;
do $$ begin
 if current_database() <> '__OWNED_DATABASE__' or current_database() not like 'eddy_evidence_p2a_%'
    or current_setting('cluster_name') not like 'eddy-p2c-infra-%' then
   raise exception 'Owned fictional database required';
 end if;
end $$;
create role eddy_handoff_login login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create role eddy_handoff_executor nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema eddy_handoff_private;
revoke all on schema eddy_handoff_private from public,anon,authenticated;
grant usage on schema eddy_handoff_private to eddy_handoff_login,eddy_handoff_executor;
grant usage on schema public to eddy_handoff_executor;

-- New private transaction proof only: no recipient/body/token, no original edits.
-- Owned by the installer, not the executor; login has no table privileges.
create table eddy_handoff_private.transaction_bindings(
 attempt_id uuid primary key,
 backend_id integer not null,
 transaction_id xid8 not null
);
alter table eddy_handoff_private.transaction_bindings enable row level security;
revoke all on eddy_handoff_private.transaction_bindings from public,anon,authenticated,eddy_handoff_login;
grant select,insert on eddy_handoff_private.transaction_bindings to eddy_handoff_executor;
create policy binding_read on eddy_handoff_private.transaction_bindings for select to eddy_handoff_executor
 using(session_user='eddy_handoff_login' and backend_id=pg_backend_pid() and transaction_id=pg_current_xact_id());
create policy binding_insert on eddy_handoff_private.transaction_bindings for insert to eddy_handoff_executor
 with check(session_user='eddy_handoff_login' and backend_id=pg_backend_pid() and transaction_id=pg_current_xact_id());

-- Existing invoker functions use rowtypes/SELECT * on these four tables.
grant select on public.marketing_email_attempts,public.outreach_drafts,public.prospects,public.system_config to eddy_handoff_executor;
grant select on public.marketing_email_handoff_claims to eddy_handoff_executor;
-- Column-exact dependencies of the two unchanged security-invoker views.
grant select(id,context,prospect_id) on public.leads to eddy_handoff_executor;
grant select(id,context,prospect_id,lead_id,source,confirmed_at,google_event_id) on public.bookings to eddy_handoff_executor;
grant select(id,prospect_id,stage_source,stage_source_id) on public.deals to eddy_handoff_executor;
grant select(id,prospect_id) on public.tasks to eddy_handoff_executor;
grant select(id,primary_prospect_id) on public.clients to eddy_handoff_executor;
grant select(id,record_type,record_id,classification,reason,actor,evidence,created_at) on public.production_record_classifications to eddy_handoff_executor;
grant select on public.latest_production_record_classifications,public.production_record_classification_status to eddy_handoff_executor;
grant select(email_normalized) on public.suppression_list to eddy_handoff_executor;
grant select(prospect_id,direction) on public.messages to eddy_handoff_executor;
grant select(id,prospect_id,status,current_step,next_action_at) on public.sequence_enrollments to eddy_handoff_executor;
-- No INSERT/DELETE, status/approval/message/token writes on existing objects.
grant update(state) on public.marketing_email_handoff_claims to eddy_handoff_executor;
grant update(last_error) on public.marketing_email_attempts to eddy_handoff_executor;
grant execute on function public.lock_marketing_email_handoff(uuid,uuid,jsonb),public.marketing_handoff_stop_reason(uuid,jsonb) to eddy_handoff_executor;

-- Dedicated executor-only policies. Existing policies remain unchanged.
create policy handoff_executor_read on public.marketing_email_attempts for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.outreach_drafts for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.prospects for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.system_config for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.marketing_email_handoff_claims for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.leads for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.bookings for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.deals for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.tasks for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.clients for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.production_record_classifications for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.suppression_list for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.messages for select to eddy_handoff_executor using(true);
create policy handoff_executor_read on public.sequence_enrollments for select to eddy_handoff_executor using(true);
create policy handoff_executor_claim_update on public.marketing_email_handoff_claims for update to eddy_handoff_executor
 using(state='claimed') with check(state='in_flight');
create policy handoff_executor_attempt_update on public.marketing_email_attempts for update to eddy_handoff_executor
 using(status='uncertain' and last_error='handoff_prepared; do not retry')
 with check(status='uncertain' and last_error='coordinated_handoff_in_flight; do not retry');

create function eddy_handoff_private.authorize(p_attempt_id uuid,p_token uuid,p_message jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare decision jsonb;
begin
 if session_user <> 'eddy_handoff_login' or current_database() <> '__OWNED_DATABASE__' then
   raise insufficient_privilege using message='Handoff session identity denied';
 end if;
 -- Validate capability before revealing any attempt-specific decision or lock.
 if p_attempt_id is null or p_token is null or jsonb_typeof(p_message) is distinct from 'object'
    or not exists(select 1 from public.marketing_email_handoff_claims h
                  join public.marketing_email_attempts a on a.id=h.attempt_id
                  where h.attempt_id=p_attempt_id and h.token=p_token and h.state='claimed'
                    and a.kind='prospecting' and a.status='uncertain'
                    and a.last_error='handoff_prepared; do not retry') then
   return jsonb_build_object('allowed',false,'no_handoff',false,'reason','handoff_unverified');
 end if;
 decision:=public.lock_marketing_email_handoff(p_attempt_id,p_token,p_message);
 if decision->'allowed'='true'::jsonb then
   insert into eddy_handoff_private.transaction_bindings(attempt_id,backend_id,transaction_id)
     values(p_attempt_id,pg_backend_pid(),pg_current_xact_id());
 end if;
 return decision;
end; $$;

create function eddy_handoff_private.verify_transaction(p_attempt_id uuid,p_token uuid,p_backend_id integer,p_transaction_id xid8)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if session_user <> 'eddy_handoff_login' or current_database() <> '__OWNED_DATABASE__' then
   raise insufficient_privilege using message='Handoff session identity denied';
 end if;
 if p_backend_id is distinct from pg_backend_pid() or p_transaction_id is distinct from pg_current_xact_id() then return false; end if;
 return exists(
   select 1 from eddy_handoff_private.transaction_bindings b
     join public.marketing_email_handoff_claims h on h.attempt_id=b.attempt_id
     join public.marketing_email_attempts a on a.id=h.attempt_id
   where b.attempt_id=p_attempt_id and b.backend_id=pg_backend_pid() and b.transaction_id=pg_current_xact_id()
     and h.token=p_token and h.state='in_flight' and a.status='uncertain'
     and a.last_error='coordinated_handoff_in_flight; do not retry'
     and exists(select 1 from pg_catalog.pg_locks l where l.pid=pg_backend_pid() and l.locktype='advisory'
       and l.granted and l.objsubid=1
       and ((l.classid::bigint<<32)|l.objid::bigint)=pg_catalog.hashtextextended('marketing-recipient:'||pg_catalog.lower(pg_catalog.btrim(a.message->>'to')),0))
 );
end; $$;
-- No externally visible PUBLIC EXECUTE window: CREATE/restrict/owner transfer atomic.
revoke all on function eddy_handoff_private.authorize(uuid,uuid,jsonb),eddy_handoff_private.verify_transaction(uuid,uuid,integer,xid8) from public,anon,authenticated;
grant execute on function eddy_handoff_private.authorize(uuid,uuid,jsonb),eddy_handoff_private.verify_transaction(uuid,uuid,integer,xid8) to eddy_handoff_login;
-- Installer is CREATEROLE, not superuser. Temporary ownership-transfer authority
-- applies only to this new role/schema and is revoked in the same transaction.
grant eddy_handoff_executor to eddy_p2a_installer with set true;
grant create on schema eddy_handoff_private to eddy_handoff_executor;
alter function eddy_handoff_private.authorize(uuid,uuid,jsonb) owner to eddy_handoff_executor;
alter function eddy_handoff_private.verify_transaction(uuid,uuid,integer,xid8) owner to eddy_handoff_executor;
revoke create on schema eddy_handoff_private from eddy_handoff_executor;
revoke eddy_handoff_executor from eddy_p2a_installer;
revoke eddy_handoff_login from eddy_p2a_installer;
COMMIT;
