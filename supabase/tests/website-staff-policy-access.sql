-- Existing active/inactive staff IDs are used only in transaction-local claims. No profiles changed.
begin;
set local qa.expect_hardened=true;
create temporary table qa_staff_policies as select tablename,policyname,qual,with_check from pg_policies where schemaname='public' and (tablename,policyname) in (('booking_change_requests','Admins manage booking change requests'),('client_contacts','Admins manage client contacts'),('client_saved_event_packages','Admins manage saved event packages'),('clients','Allow admin manage clients'),('event_attendees','Admins manage event attendees'),('event_feedback','Admins can read event feedback'),('event_requests','Admins manage event requests'),('leads','Allow admin read/write'));
create temporary table qa_staff_results(scenario text,policy text,passed boolean);
grant select on qa_staff_policies to authenticated;
grant insert on qa_staff_results to authenticated;
do $test$
declare admin_actor uuid; actor uuid; foreign_client uuid:=gen_random_uuid(); f record; scenario text; allowed boolean; actual boolean; hardened boolean:=current_setting('qa.expect_hardened')::boolean;
begin
 select id into admin_actor from public.users where role='admin' and active order by id limit 1;
 if admin_actor is null then raise exception 'Need active admin for permitted-access test';end if;
 insert into public.clients(id,name) values(foreign_client,'EDDY QA staff-policy rollback fixture');
 foreach scenario in array array['active_admin','anonymous_admin','inactive_admin','ordinary_client_spoofed_metadata'] loop
   actor:=case when scenario='inactive_admin' then (select id from public.users where role='admin' and not active order by id limit 1) when scenario='ordinary_client_spoofed_metadata' then 'd4bfd73d-7a6a-47d6-a450-0733844e5965'::uuid else admin_actor end;
   perform set_config('request.jwt.claim.sub',actor::text,true);
   perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','is_anonymous',scenario='anonymous_admin','user_metadata',jsonb_build_object('role','admin','active',true))::text,true);
   execute 'set local role authenticated';
   allowed:=scenario='active_admin' or (scenario in ('anonymous_admin','inactive_admin') and not hardened);
   for f in select * from qa_staff_policies loop
     execute 'select '||f.qual into actual;
     if actual is distinct from allowed then raise exception 'Unexpected USING for %, %',f.policyname,scenario;end if;
     if f.with_check is not null then
       execute 'select '||f.with_check into actual;
       if actual is distinct from allowed then raise exception 'Unexpected WITH CHECK for %, %',f.policyname,scenario;end if;
     end if;
     insert into qa_staff_results values(scenario,f.tablename||': '||f.policyname,true);
   end loop;
   select exists(select 1 from public.clients where id=foreign_client) into actual;
   if actual is distinct from allowed then raise exception 'Unexpected actual foreign client read for %',scenario;end if;
   insert into qa_staff_results values(scenario,'actual client row visibility',true);
   execute 'reset role';
 end loop;
end $test$;
select * from qa_staff_results order by scenario,policy;
rollback;
