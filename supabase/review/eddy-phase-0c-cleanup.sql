-- Optional operator-only review step, separate from migrations. Use psql -X
-- with ON_ERROR_STOP, BEGIN ISOLATION LEVEL SERIALIZABLE and UTC for preview,
-- apply and undo. Include this file inside that transaction. There is no call
-- to either function here. Review the manifest privately before any change.
-- pg_temp.cancel_reviewed_tasks(jsonb) expects [{id,revision,cohort,source},...].
-- Save the returned batch UUID for pg_temp.restore_reviewed_tasks(uuid).
-- Verify counts and evidence before commit. Roll back on any discrepancy.
set local timezone='UTC';
\ir eddy-phase-0c-preview.sql

create table if not exists automation.eddy_task_cancellations (
  batch uuid not null, task_id uuid not null, cohort text not null, source text not null,
  original_status text not null, due_at timestamptz, created_at timestamptz, updated_at timestamptz,
  original_revision text not null, cancelled_revision text not null,
  cancelled_at timestamptz not null default now(), restored_at timestamptz,
  primary key(batch,task_id)
);
alter table automation.eddy_task_cancellations enable row level security;
revoke all on automation.eddy_task_cancellations from public,anon,authenticated,service_role;

create function pg_temp.cancel_reviewed_tasks(approved jsonb) returns uuid
language plpgsql set search_path='' as $$
declare token uuid:=gen_random_uuid(); n integer;
begin
  if current_setting('transaction_isolation')<>'serializable'
    or current_setting('TimeZone')<>'UTC' or coalesce(jsonb_array_length(approved),0) not between 1 and 80
    or to_regprocedure('automation.eddy_close_expired_holiday_tasks()') is null then
    raise exception 'Check lifecycle migration, transaction and reviewed manifest';
  end if;
  with matches as materialized (
    select e.* from pg_temp.eligible_eddy_tasks e
    join jsonb_to_recordset(approved) a(id uuid,revision text,cohort text,source text)
      using(id,revision,cohort,source)
  ), changed as (
    update public.tasks t set status='cancelled',updated_at=now()
    from matches m where m.id=t.id and t.status='open' and md5(to_jsonb(t)::text)=m.revision
    returning t.id,md5(to_jsonb(t)::text) as after_revision
  )
  insert into automation.eddy_task_cancellations
    (batch,task_id,cohort,source,original_status,due_at,created_at,updated_at,original_revision,cancelled_revision)
  select token,m.id,m.cohort,m.source,m.status,m.due_at,m.created_at,m.updated_at,m.revision,c.after_revision
  from matches m join changed c using(id);
  get diagnostics n=row_count;
  if n<>jsonb_array_length(approved) then raise exception 'Reviewed tasks have changed'; end if;
  return token;
end $$;

create function pg_temp.restore_reviewed_tasks(token uuid) returns integer
language plpgsql set search_path='' as $$
declare n integer; expected integer;
begin
  select count(*) into expected from automation.eddy_task_cancellations where batch=token and restored_at is null;
  if current_setting('transaction_isolation')<>'serializable'
    or current_setting('TimeZone')<>'UTC' or expected=0 then raise exception 'Check transaction and batch'; end if;
  with restored as (
    update public.tasks t set status=j.original_status,updated_at=now()
    from automation.eddy_task_cancellations j where j.batch=token and j.restored_at is null
      and t.id=j.task_id and t.status='cancelled' and md5(to_jsonb(t)::text)=j.cancelled_revision
    returning t.id
  )
  update automation.eddy_task_cancellations j set restored_at=now()
  from restored r where j.batch=token and j.task_id=r.id and j.restored_at is null;
  get diagnostics n=row_count;
  if n<>expected then raise exception 'Cancelled tasks have changed'; end if;
  return n;
end $$;
