-- Protect Website event-date holds at the write boundary. No game/host dashboard
-- tables, functions, permissions or settings are modified.
create function public.guard_website_event_capacity_hold()
returns trigger language plpgsql security invoker set search_path='' as $$
declare capacity jsonb;
begin
  if new.status not in ('tentative','confirmed')
     or (new.status='tentative' and new.expires_at<=now()) then return new; end if;
  -- Keeping an already occupied seat (e.g. attaching the paid event) is not a
  -- second reservation. Releasing a hold must remain possible during an outage.
  if tg_op='UPDATE' then
    if old.status in ('tentative','confirmed')
       and (old.status='confirmed' or old.expires_at>now())
       and new.host_id=old.host_id and new.starts_at=old.starts_at and new.ends_at=old.ends_at then
      return new;
    end if;
    if old.status='tentative' and old.expires_at<=now() and new.status='confirmed' then
      raise exception using errcode='P0001',message='event_capacity_hold_expired';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('website-event-capacity:'||new.host_id::text,0));
  capacity:=public.check_event_capacity(new.starts_at,new.ends_at,new.host_id,new.id);
  if not coalesce((capacity->>'available')::boolean,false) then
    raise exception using errcode='P0001',message='event_capacity_unavailable',detail=coalesce(capacity->>'reason','capacity_check_failed');
  end if;
  return new;
end $$;
revoke all on function public.guard_website_event_capacity_hold() from public,anon,authenticated;
grant execute on function public.guard_website_event_capacity_hold() to service_role;
create trigger website_event_capacity_write_guard
before insert or update of status,host_id,starts_at,ends_at,expires_at
on public.event_capacity_holds
for each row execute function public.guard_website_event_capacity_hold();
-- Rollback: drop trigger website_event_capacity_write_guard on public.event_capacity_holds;
--           drop function public.guard_website_event_capacity_hold();
