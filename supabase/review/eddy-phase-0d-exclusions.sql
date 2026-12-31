-- Operator only. Outside migration history. Include inside a SERIALIZABLE
-- transaction in psql with ON_ERROR_STOP. Defines helpers, never calls them.
set local time zone 'UTC';

-- Only the two previously reviewed slots. Never use a title search or a date
-- range to select a batch. A changed relationship requires a new review.
create temporary view eddy_exclusion_preview as
select r.id,r.completed_event_id as event_id,r.eligible_at,
       md5(jsonb_build_array(r,e,c,s.classification,s.classified_at)::text) as revision,
       md5(jsonb_build_array(e,c,s.classification,s.classified_at)::text) as source_revision
from public.rebooking_eligibilities r
join public.events e on e.id=r.completed_event_id and e.client_id=r.client_id
join public.clients c on c.id=r.client_id
join public.production_record_classification_status s on s.record_type='client' and s.record_id=c.id
join (values
  ('2027-02-13 23:24:58.669293+00'::timestamptz,'fixture'),
  ('2027-02-19 20:20:01.224361+00'::timestamptz,'rehearsal')
) slot(due,marker) on slot.due=r.eligible_at and lower(e.title) like '%'||slot.marker||'%'
where r.status='pending' and r.skip_reason is null and r.completed_deal_id is null
  and r.client_contact_id is null and r.eddy_review_revision is null and r.eddy_review_ready_at is null
  and e.status::text='completed' and e.completed_at+interval '2160 hours'=r.eligible_at
  and s.classification='unresolved' and c.primary_prospect_id is null
  and not exists(select from public.client_contacts x where x.client_id=c.id)
  and not exists(select from public.deals d where d.event_id=e.id or d.client_id=c.id);

create table if not exists automation.eddy_rebooking_exclusions(
  batch uuid not null, eligibility_id uuid not null, original_revision text not null,
  source_revision text not null,
  skipped_revision text not null, skipped_at timestamptz not null default now(),
  operator_name text not null default current_user, restored_at timestamptz, restored_by text,
  primary key(batch,eligibility_id)
);
alter table automation.eddy_rebooking_exclusions enable row level security;
revoke all on automation.eddy_rebooking_exclusions from public,anon,authenticated,service_role;

create function pg_temp.exclude_eddy_rehearsals(approved jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare token uuid:=gen_random_uuid(); n integer;
begin
  if current_setting('transaction_isolation')<>'serializable'
    or not exists(select from public.system_config where id and outbound_mode='off'
                  and not sequence_followups_enabled and not warm_relationship_signals_enabled)
    or current_setting('TimeZone')<>'UTC' then raise exception 'Unsafe session or outreach configuration'; end if;
  perform 1 from public.rebooking_eligibilities r join pg_temp.eddy_exclusion_preview v on v.id=r.id
    order by r.id for update of r nowait;
  if (select count(*)<>2 or count(distinct eligible_at)<>2 or count(distinct event_id)<>2
      from pg_temp.eddy_exclusion_preview)
     or approved is distinct from (select jsonb_agg(to_jsonb(v) order by v.id) from pg_temp.eddy_exclusion_preview v)
    then raise exception 'Reviewed pair missing or changed'; end if;

  with reviewed as materialized (select * from pg_temp.eddy_exclusion_preview),
  changed as (
    update public.rebooking_eligibilities r set status='skipped',skip_reason='reviewed_noncommercial_qa',updated_at=now()
    from reviewed v where r.id=v.id and r.status='pending'
    returning r.id,v.revision,v.source_revision,md5(to_jsonb(r)::text) after_hash
  )
  insert into automation.eddy_rebooking_exclusions(batch,eligibility_id,original_revision,source_revision,skipped_revision)
    select token,id,revision,source_revision,after_hash from changed;
  get diagnostics n=row_count;
  if n<>2 then raise exception 'Incomplete exclusion'; end if;
  return token;
end $$;

create function pg_temp.undo_eddy_exclusions(token uuid) returns integer
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
  if current_setting('transaction_isolation')<>'serializable' or current_setting('TimeZone')<>'UTC'
    or not exists(select from public.system_config where id and outbound_mode='off'
                  and not sequence_followups_enabled and not warm_relationship_signals_enabled)
    then raise exception 'Unsafe session or outreach configuration'; end if;
  with restored as (
    update public.rebooking_eligibilities r set status='pending',skip_reason=null,updated_at=now()
    from automation.eddy_rebooking_exclusions j
    where j.batch=token and j.restored_at is null and j.eligibility_id=r.id
      and r.status='skipped' and r.skip_reason='reviewed_noncommercial_qa'
      and md5(to_jsonb(r)::text)=j.skipped_revision
    returning r.id
  )
  update automation.eddy_rebooking_exclusions j set restored_at=now(),restored_by=current_user
  from restored where j.batch=token and j.eligibility_id=restored.id;
  get diagnostics n=row_count;
  if n<>2 or (select count(*) from pg_temp.eddy_exclusion_preview v
               join automation.eddy_rebooking_exclusions j on j.eligibility_id=v.id and j.batch=token
                 and v.source_revision=j.source_revision)<>2
    then raise exception 'Changed or missing exclusion batch'; end if;
  return n;
end $$;
