-- Forward rollback plan; review/approval required before execution. No client data deletion.
begin;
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
commit;
