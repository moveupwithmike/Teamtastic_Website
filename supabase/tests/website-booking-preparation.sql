begin;
set local role service_role;
do $$ declare p uuid; b uuid; other_task uuid; bt uuid; i integer; mail text; saved_description text;
begin
 mail:='qa-website-booking-prep-'||gen_random_uuid()::text||'@example.invalid';
 insert into public.prospects(full_name,email,source,metadata) values('EDDY QA Website prep',mail,'native_booking','{"synthetic_test":true}') returning id into p;
 select id into bt from public.booking_types where slug='intro-call-15';
 insert into public.tasks(prospect_id,title,source,fingerprint) values(p,'QA cleanup recovery — preserve','booking_cleanup_failure','booking:cleanup:qa:'||gen_random_uuid()::text) returning id into other_task;
 for i in 1..3 loop
  insert into public.bookings(booking_type_id,prospect_id,name,email,visitor_timezone,starts_at,ends_at,blocked_starts_at,blocked_ends_at,status,hold_expires_at,manage_token_hash,context)
  values(bt,p,'EDDY QA Website prep',mail,'America/New_York',timestamptz '2099-06-01 14:00Z'+make_interval(days=>i),timestamptz '2099-06-01 14:15Z'+make_interval(days=>i),timestamptz '2099-06-01 13:55Z'+make_interval(days=>i),timestamptz '2099-06-01 14:25Z'+make_interval(days=>i),'held',now()+interval '1 hour',gen_random_uuid()::text,'{"synthetic_test":true}') returning id into b;
  update public.bookings set status='confirmed',confirmed_at=now() where id=b;
  if not exists(select 1 from public.tasks where fingerprint='booking:prep:'||b::text and status='open') then raise exception 'Confirmed call has no preparation task';end if;
  update public.tasks set status=case when i=2 then 'completed' else 'in_progress' end where fingerprint='booking:prep:'||b::text;
  update public.bookings set status=case when i=1 then 'rescheduled' else 'cancelled' end where id=b;
  if not exists(select 1 from public.tasks where fingerprint='booking:prep:'||b::text and status=case when i=2 then 'completed' else 'cancelled' end) then raise exception 'Obsolete preparation task not closed, or completed task changed';end if;
  select description into saved_description from public.tasks where fingerprint='booking:prep:'||b::text;
  update public.bookings set status=status where id=b;
  if (select description from public.tasks where fingerprint='booking:prep:'||b::text) is distinct from saved_description then raise exception 'Repeated cleanup changed the task again';end if;
 end loop;
 if (select status from public.tasks where id=other_task)<>'open' then raise exception 'Recovery task incorrectly closed';end if;
 if has_function_privilege('anon','public.close_website_booking_prep_task()','execute') or has_function_privilege('authenticated','public.close_website_booking_prep_task()','execute') then raise exception 'Browser execution allowed';end if;
end $$;
rollback;
select 'PASS: confirmation creates prep; reschedule/cancellation close open and in-progress prep; completed/recovery tasks preserved; repeat cleanup idempotent; server-only function; all fixtures rolled back' as evidence;
