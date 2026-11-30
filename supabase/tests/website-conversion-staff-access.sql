-- Read-only existing lead/deal match; conversion uses NULL request/event and must stop before mutation.
begin;
set local qa.expect_hardened=true;
create temporary table qa_conversion_guard_results(scenario text,check_name text,passed boolean);
grant insert on qa_conversion_guard_results to authenticated;
do $test$
declare scenario text; actor uuid; active_actor uuid; inactive_actor uuid; matched_lead uuid; allowed boolean; seen bigint; error_code text; error_message text; hardened boolean:=current_setting('qa.expect_hardened')::boolean;
begin
 select id into active_actor from public.users where role='admin' and active order by id limit 1;
 select id into inactive_actor from public.users where role='admin' and not active order by id limit 1;
 select l.id into matched_lead from public.leads l join public.deals d on d.prospect_id=l.prospect_id limit 1;
 if active_actor is null or inactive_actor is null or matched_lead is null then raise exception 'Required read-only fixtures unavailable';end if;
 foreach scenario in array array['active_admin','anonymous_admin','inactive_admin','ordinary_client_spoofed_metadata'] loop
   actor:=case when scenario='inactive_admin' then inactive_actor when scenario='ordinary_client_spoofed_metadata' then 'd4bfd73d-7a6a-47d6-a450-0733844e5965'::uuid else active_actor end;
   perform set_config('request.jwt.claim.sub',actor::text,true);
   perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','is_anonymous',scenario='anonymous_admin','user_metadata',jsonb_build_object('role','admin','active',true))::text,true);
   execute 'set local role authenticated';
   allowed:=scenario='active_admin' or (scenario in ('anonymous_admin','inactive_admin') and not hardened);
   select count(*) into seen from public.get_lead_conversion_deals(matched_lead);
   if (seen>0) is distinct from allowed then raise exception 'Unexpected deal visibility for %',scenario;end if;
   insert into qa_conversion_guard_results values(scenario,'conversion deal read guard',true);
   error_code:=null;error_message:=null;
   begin perform public.finalize_event_request_conversion(null,null,null);exception when others then get stacked diagnostics error_code=returned_sqlstate,error_message=message_text;end;
   if allowed then
     if error_message is distinct from 'Event request not found' then raise exception 'Permitted admin did not reach input validation: %, %',error_code,error_message;end if;
   elsif error_code is distinct from '42501' then raise exception 'Unauthorized conversion reached business logic: %, %',scenario,error_code;
   end if;
   insert into qa_conversion_guard_results values(scenario,'conversion write guard; no existing request or event targeted',true);
   execute 'reset role';
 end loop;
end $test$;
select * from qa_conversion_guard_results order by scenario,check_name;
rollback;
