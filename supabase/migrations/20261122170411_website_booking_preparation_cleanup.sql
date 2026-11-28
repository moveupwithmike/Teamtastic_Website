-- Close only the obsolete Website appointment preparation task. Customer
-- bookings, recovery work, completed tasks and unrelated tasks remain intact.
create function public.close_website_booking_prep_task()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.status in ('rescheduled','cancelled','expired','failed') then
    update public.tasks
    set status='cancelled',updated_at=now(),
        description=coalesce(description,'')||E'\nClosed automatically: booking '||new.status||'.'
    where source='native_booking'
      and fingerprint='booking:prep:'||new.id::text
      and status in ('open','in_progress');
  end if;
  return new;
end $$;
revoke all on function public.close_website_booking_prep_task() from public,anon,authenticated;
grant execute on function public.close_website_booking_prep_task() to service_role;
create trigger website_booking_prep_cleanup
after update of status on public.bookings
for each row execute function public.close_website_booking_prep_task();
-- Rollback: drop trigger website_booking_prep_cleanup on public.bookings;
--           drop function public.close_website_booking_prep_task();
