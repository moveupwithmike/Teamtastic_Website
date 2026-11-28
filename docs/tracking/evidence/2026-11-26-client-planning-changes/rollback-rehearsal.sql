begin;
-- Client booking-change approval only; no raw event table grants or Game/Host commands.
do $source_guard$ begin
 if md5(pg_get_functiondef('public.resolve_booking_change_request(uuid,text)'::regprocedure))<>'9450b433e27387ec462c5a6aa1b1d1c6' or to_regprocedure('private.resolve_booking_change_request(uuid,text)') is not null or to_regprocedure('private.validate_client_booking_change_request()') is not null then raise exception 'Booking change contract changed since review; refresh this repair';end if;
end;$source_guard$;
CREATE OR REPLACE FUNCTION private.resolve_booking_change_request(p_request_id uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  change_request public.booking_change_requests%rowtype;
  event_row public.events%rowtype;
  new_start timestamptz;
begin
  if p_decision not in ('approved', 'declined') then
    raise exception 'Decision must be approved or declined' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.users
    where id = (select auth.uid()) and role = 'admin' and active
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into change_request
  from public.booking_change_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Booking change request not found' using errcode = 'P0002';
  end if;
  if change_request.status <> 'pending' then
    raise exception 'Booking change request has already been resolved' using errcode = 'P0001';
  end if;

  select * into event_row
  from public.events
  where id = change_request.event_id
  for update;

  if not found then
    raise exception 'Event not found' using errcode = 'P0002';
  end if;

  if p_decision = 'approved' then
    if event_row.client_id is distinct from change_request.client_id then
      raise exception 'Event and request must belong to the same client' using errcode='42501';
    end if;
    if event_row.archived_at is not null or event_row.status in ('completed','cancelled') then
      raise exception 'Closed events cannot be changed' using errcode='22023';
    end if;
  end if;

  if p_decision = 'approved' and change_request.request_type = 'cancellation' then
    update public.events
    set status = 'cancelled'::public.event_status,
        updated_at = now()
    where id = event_row.id;
  elsif p_decision = 'approved' and change_request.request_type = 'reschedule' then
    if change_request.proposed_date is null or change_request.proposed_time is null then
      raise exception 'Reschedule request is missing its proposed date or time' using errcode = '22023';
    end if;
    if not exists (
      select 1 from pg_catalog.pg_timezone_names
      where name = coalesce(change_request.proposed_timezone, 'UTC')
    ) then
      raise exception 'Reschedule request has an invalid timezone' using errcode = '22023';
    end if;

    new_start := make_timestamptz(
      extract(year from change_request.proposed_date)::int,
      extract(month from change_request.proposed_date)::int,
      extract(day from change_request.proposed_date)::int,
      split_part(change_request.proposed_time, ':', 1)::int,
      split_part(change_request.proposed_time, ':', 2)::int,
      0,
      coalesce(change_request.proposed_timezone, 'UTC')
    );

    if new_start <= now() then raise exception 'Choose a future date and time' using errcode='22023';end if;

    update public.events
    set scheduled_start_time = new_start,
        updated_at = now()
    where id = event_row.id;
  end if;

  update public.booking_change_requests
  set status = p_decision,
      resolved_at = now(),
      resolved_by = (select auth.uid()),
      updated_at = now()
  where id = change_request.id;

  return jsonb_build_object(
    'request_id', change_request.id,
    'event_id', change_request.event_id,
    'status', p_decision,
    'request_type', change_request.request_type,
    'scheduled_start_time', case
      when p_decision = 'approved' and change_request.request_type = 'reschedule' then new_start
      else event_row.scheduled_start_time
    end,
    'event_status', case
      when p_decision = 'approved' and change_request.request_type = 'cancellation' then 'cancelled'
      else event_row.status::text
    end
  );
end;
$function$;

revoke all on function private.resolve_booking_change_request(uuid,text) from public,anon;
grant execute on function private.resolve_booking_change_request(uuid,text) to authenticated,service_role;
create or replace function public.resolve_booking_change_request(p_request_id uuid,p_decision text) returns jsonb language sql security invoker set search_path='' as $wrapper$select private.resolve_booking_change_request(p_request_id,p_decision);$wrapper$;
create function private.validate_client_booking_change_request()
returns trigger language plpgsql security invoker set search_path=''
as $guard_request$
declare event_row public.events%rowtype;zone text;proposed_start timestamptz;
begin
 if new.status<>'pending' then return new;end if;
 select * into event_row from public.events where id=new.event_id;
 if event_row.id is null or event_row.client_id is distinct from new.client_id or event_row.archived_at is not null or event_row.status in ('completed','cancelled') then
  raise exception 'This event is not available for booking changes' using errcode='22023';end if;
 new.reason:=btrim(coalesce(new.reason,''));
 if char_length(new.reason) not between 1 and 500 then raise exception 'Enter a reason of 1 to 500 characters' using errcode='22023';end if;
 if new.request_type='reschedule' then
  if new.proposed_date is null or new.proposed_time is null or new.proposed_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Choose a valid new date and time' using errcode='22023';end if;
  zone:=coalesce(nullif(btrim(new.proposed_timezone),''),'UTC');
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=zone) then raise exception 'Choose a valid timezone' using errcode='22023';end if;
  proposed_start:=make_timestamptz(extract(year from new.proposed_date)::int,extract(month from new.proposed_date)::int,extract(day from new.proposed_date)::int,split_part(new.proposed_time,':',1)::int,split_part(new.proposed_time,':',2)::int,0,zone);
  if proposed_start<=now() then raise exception 'Choose a future date and time' using errcode='22023';end if;
  new.proposed_timezone:=zone;
 end if;
 return new;
end;
$guard_request$;
revoke all on function private.validate_client_booking_change_request() from public,anon,authenticated,service_role;
create trigger validate_client_booking_change_request before insert or update on public.booking_change_requests for each row execute function private.validate_client_booking_change_request();

-- Forward rollback plan; review/approval required before execution. No client data deletion.
do $$begin
 if not exists(select 1 from pg_proc where oid='public.resolve_booking_change_request(uuid,text)'::regprocedure and not prosecdef and prosrc='select private.resolve_booking_change_request(p_request_id,p_decision);') then raise exception 'Resolver changed; do not roll back a different release';end if;
end $$;
CREATE OR REPLACE FUNCTION public.resolve_booking_change_request(p_request_id uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  change_request public.booking_change_requests%rowtype;
  event_row public.events%rowtype;
  new_start timestamptz;
begin
  if p_decision not in ('approved', 'declined') then
    raise exception 'Decision must be approved or declined' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.users
    where id = (select auth.uid()) and role = 'admin'
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into change_request
  from public.booking_change_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Booking change request not found' using errcode = 'P0002';
  end if;
  if change_request.status <> 'pending' then
    raise exception 'Booking change request has already been resolved' using errcode = 'P0001';
  end if;

  select * into event_row
  from public.events
  where id = change_request.event_id
  for update;

  if not found then
    raise exception 'Event not found' using errcode = 'P0002';
  end if;

  if p_decision = 'approved' and change_request.request_type = 'cancellation' then
    update public.events
    set status = 'cancelled'::public.event_status,
        updated_at = now()
    where id = event_row.id;
  elsif p_decision = 'approved' and change_request.request_type = 'reschedule' then
    if change_request.proposed_date is null or change_request.proposed_time is null then
      raise exception 'Reschedule request is missing its proposed date or time' using errcode = '22023';
    end if;
    if not exists (
      select 1 from pg_catalog.pg_timezone_names
      where name = coalesce(change_request.proposed_timezone, 'UTC')
    ) then
      raise exception 'Reschedule request has an invalid timezone' using errcode = '22023';
    end if;

    new_start := make_timestamptz(
      extract(year from change_request.proposed_date)::int,
      extract(month from change_request.proposed_date)::int,
      extract(day from change_request.proposed_date)::int,
      split_part(change_request.proposed_time, ':', 1)::int,
      split_part(change_request.proposed_time, ':', 2)::int,
      0,
      coalesce(change_request.proposed_timezone, 'UTC')
    );

    update public.events
    set scheduled_start_time = new_start,
        updated_at = now()
    where id = event_row.id;
  end if;

  update public.booking_change_requests
  set status = p_decision,
      resolved_at = now(),
      resolved_by = (select auth.uid()),
      updated_at = now()
  where id = change_request.id;

  return jsonb_build_object(
    'request_id', change_request.id,
    'event_id', change_request.event_id,
    'status', p_decision,
    'request_type', change_request.request_type,
    'scheduled_start_time', case
      when p_decision = 'approved' and change_request.request_type = 'reschedule' then new_start
      else event_row.scheduled_start_time
    end,
    'event_status', case
      when p_decision = 'approved' and change_request.request_type = 'cancellation' then 'cancelled'
      else event_row.status::text
    end
  );
end;
$function$;
drop trigger validate_client_booking_change_request on public.booking_change_requests;
drop function private.validate_client_booking_change_request();
drop function private.resolve_booking_change_request(uuid,text);
select jsonb_build_object('original_resolver_restored',md5(pg_get_functiondef('public.resolve_booking_change_request(uuid,text)'::regprocedure))='9450b433e27387ec462c5a6aa1b1d1c6','private_resolver_removed',to_regprocedure('private.resolve_booking_change_request(uuid,text)') is null,'validator_removed',to_regprocedure('private.validate_client_booking_change_request()') is null,'trigger_removed',not exists(select 1 from pg_trigger where tgname='validate_client_booking_change_request' and tgrelid='public.booking_change_requests'::regclass)) as rollback_checks;
rollback;
