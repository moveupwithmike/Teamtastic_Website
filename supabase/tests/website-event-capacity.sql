-- Isolated Website capacity fixtures. No game records or outbound switches touched.
begin;
set local role service_role;
do $$ declare h uuid; first_id uuid; adjacent_id uuid; t timestamptz:='2099-06-01 14:00:00Z'; failed boolean;
begin
 insert into public.event_capacity_hosts(name,timezone,max_concurrent_events,weekly_availability)
 values('EDDY QA WEBSITE capacity rollback','America/New_York',1,'{"monday":[{"start":"09:00","end":"18:00"}]}') returning id into h;
 insert into public.event_capacity_holds(host_id,starts_at,ends_at,expires_at,note)
 values(h,t,t+interval '1 hour',now()+interval '1 hour','EDDY QA WEBSITE capacity rollback') returning id into first_id;
 failed:=false;
 begin
  insert into public.event_capacity_holds(host_id,starts_at,ends_at,expires_at) values(h,t,t+interval '1 hour',now()+interval '1 hour');
 exception when raise_exception then
  if sqlerrm<>'event_capacity_unavailable' then raise;end if;failed:=true;
 end;
 if not failed then raise exception 'Overlapping event-date hold accepted';end if;
 -- Confirmation retains this seat and release frees it.
 update public.event_capacity_holds set status='confirmed' where id=first_id;
 update public.event_capacity_holds set status='released' where id=first_id;
 insert into public.event_capacity_holds(host_id,starts_at,ends_at,expires_at) values(h,t,t+interval '1 hour',now()+interval '1 hour') returning id into first_id;
 update public.event_capacity_holds set expires_at=now()-interval '1 second' where id=first_id;
 failed:=false;
 begin update public.event_capacity_holds set status='confirmed' where id=first_id;
 exception when raise_exception then
  if sqlerrm<>'event_capacity_hold_expired' then raise;end if;failed:=true;
 end;
 if not failed then raise exception 'Expired hold was confirmed';end if;
 insert into public.event_capacity_holds(host_id,starts_at,ends_at,expires_at) values(h,t,t+interval '1 hour',now()+interval '1 hour');
 -- Touching interval boundaries permit the next event.
 insert into public.event_capacity_holds(host_id,starts_at,ends_at,expires_at) values(h,t+interval '1 hour',t+interval '2 hours',now()+interval '1 hour') returning id into adjacent_id;
 failed:=false;
 begin update public.event_capacity_holds set starts_at=t,ends_at=t+interval '1 hour' where id=adjacent_id;
 exception when raise_exception then
  if sqlerrm<>'event_capacity_unavailable' then raise;end if;failed:=true;
 end;
 if not failed then raise exception 'Changing a reservation into an occupied slot accepted';end if;
 failed:=false;
 begin update public.event_capacity_holds set expires_at=now()+interval '1 hour' where id=first_id;
 exception when raise_exception then
  if sqlerrm<>'event_capacity_unavailable' then raise;end if;failed:=true;
 end;
 if not failed then raise exception 'Expired hold reactivation bypassed capacity';end if;
 failed:=false;
 begin
  insert into public.event_capacity_holds(host_id,starts_at,ends_at,expires_at) values(h,t-interval '8 hours',t-interval '7 hours',now()+interval '1 hour');
 exception when raise_exception then
  if sqlerrm<>'event_capacity_unavailable' then raise;end if;failed:=true;
 end;
 if not failed then raise exception 'Outside capacity hours accepted';end if;
end $$;
rollback;
select 'PASS: event overlap rejected, confirmation retains seat, release and expiry free it, expired confirmation rejected, adjacent events allowed, conflicting date changes and expired reactivation rejected, outside hours rejected; fixtures rolled back' as evidence;
