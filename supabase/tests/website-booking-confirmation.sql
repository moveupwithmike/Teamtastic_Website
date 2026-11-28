-- Website booking rollback/fencing regression. No provider calls, game records or switch changes.
begin;
set local role service_role;
set local request.jwt.claims='{"role":"service_role"}';
do $$ declare p uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); typ uuid; token text:=gen_random_uuid()::text; t timestamptz:='2098-06-17T19:00:00Z'; changed uuid; held jsonb; live_slot timestamptz;
begin
 select id into strict typ from public.booking_types where active order by id limit 1;
 insert into public.prospects(id,full_name,email,source,metadata) values(p,'EDDY QA booking rollback','booking-qa-'||token||'@example.invalid','native_booking','{"synthetic_test":true}');

 -- Exercise the actual public Website reservation contract with all controls unchanged.
 select (date_trunc('day',now())+interval '8 days 19 hours') into live_slot;
 held:=public.hold_booking_slot('intro-call-15','EDDY QA booking rollback','booking-qa-'||token||'@example.invalid',null,'America/New_York',live_slot,null,'qa_booking_cleanup','{"synthetic_test":true}'::jsonb,'qa-rpc-'||token);
 if held->>'held' is distinct from 'true' then raise exception 'Website reservation failed: %',held;end if;
 perform public.fail_booking_hold((held->>'booking_id')::uuid,'QA reservation release');
 if not exists(select 1 from public.bookings where id=(held->>'booking_id')::uuid and status='failed') then raise exception 'Actual reserved slot not released';end if;
 insert into public.bookings(id,booking_type_id,prospect_id,name,email,visitor_timezone,starts_at,ends_at,blocked_starts_at,blocked_ends_at,status,hold_expires_at,manage_token_hash,source,context)
 values(b,typ,p,'EDDY QA booking rollback','booking-qa-'||token||'@example.invalid','America/New_York',t,t+interval '15 minutes',t,t+interval '15 minutes','held',now()+interval '5 minutes','qa-'||token,'qa_booking_cleanup','{"synthetic_test":true}');
 perform public.fail_booking_hold(b,'qa_provider_failure');
 if (select status from public.bookings where id=b)<>'failed' then raise exception 'Failed hold not released';end if;
 update public.bookings set status='confirmed',confirmed_at=now() where id=b and status='held' returning id into changed;
 if changed is not null then raise exception 'Late confirmation rewrote failed hold';end if;
 -- Confirmed wins first: the failure operation must not change it.
 update public.bookings set status='held' where id=b;
 update public.bookings set status='confirmed',confirmed_at=now(),google_event_id='QA_SIMULATED_CALENDAR',zoom_meeting_id='QA_SIMULATED_ZOOM' where id=b and status='held';
 perform public.fail_booking_hold(b,'qa_response_lost');
 if not exists(select 1 from public.bookings where id=b and status='confirmed' and google_event_id='QA_SIMULATED_CALENDAR' and zoom_meeting_id='QA_SIMULATED_ZOOM') then raise exception 'Confirmed booking damaged by failure cleanup';end if;
 -- Failed rows stop blocking the same time slot.
 update public.bookings set status='failed' where id=b;
 insert into public.bookings(booking_type_id,prospect_id,name,email,visitor_timezone,starts_at,ends_at,blocked_starts_at,blocked_ends_at,status,hold_expires_at,manage_token_hash,source,context)
 values(typ,p,'EDDY QA released slot','booking-qa-'||token||'@example.invalid','America/New_York',t,t+interval '15 minutes',t,t+interval '15 minutes','held',now()+interval '5 minutes','qa-reuse-'||token,'qa_booking_cleanup','{"synthetic_test":true}');

 -- PostgREST upsert cannot infer this live partial fingerprint index; use
 -- ordinary insert and treat duplicate-key as the existing recovery task.
 begin
  insert into public.tasks(prospect_id,title,source,fingerprint) values(p,'EDDY QA cleanup','native_booking_cleanup_failure','qa-cleanup:'||token)
  on conflict(fingerprint) do nothing;
  raise exception 'Expected partial-index upsert reproduction';
 exception when invalid_column_reference then null;end;
 insert into public.tasks(prospect_id,title,source,fingerprint) values(p,'EDDY QA cleanup','native_booking_cleanup_failure','qa-cleanup:'||token);
 begin
  insert into public.tasks(prospect_id,title,source,fingerprint) values(p,'EDDY QA cleanup','native_booking_cleanup_failure','qa-cleanup:'||token);
 exception when unique_violation then null;end;
 if (select count(*) from public.tasks where fingerprint='qa-cleanup:'||token)<>1 then raise exception 'Recovery task duplicated';end if;
end $$;
rollback;
select 'PASS: held slot releases, late confirmation cannot revive a failed hold, confirmed bookings survive failure cleanup, released slots are reusable; all fixtures rolled back' as evidence;
