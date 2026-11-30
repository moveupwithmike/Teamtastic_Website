-- Uses existing staff/lead read fixtures. Write-capable calls stop at missing-record/input validation; no business mutations.
begin;set local qa.expect_hardened=true;
create temporary table commercial_access_results(test text,passed boolean);
grant insert on commercial_access_results to authenticated,service_role,anon;
do $commercial$
declare actor uuid; active_admin uuid; inactive_admin uuid; lead_fixture uuid; scenario text; f record; code text; denied boolean; expected boolean; n integer; hardened boolean:=current_setting('qa.expect_hardened')::boolean;
begin
 select id into active_admin from public.users where role='admin' and active order by id limit 1;
 select id into inactive_admin from public.users where role='admin' and not active order by id limit 1;
 select l.id into lead_fixture from public.leads l join public.deals d on d.prospect_id=l.prospect_id limit 1;
 if active_admin is null or inactive_admin is null or lead_fixture is null then raise exception 'Existing read-only staff fixtures unavailable';end if;
 foreach scenario in array array['active_admin','inactive_admin','anonymous_admin','revoked_admin_session','ordinary_client_spoofed_metadata'] loop
  actor:=case when scenario='inactive_admin' then inactive_admin when scenario='ordinary_client_spoofed_metadata' then 'd4bfd73d-7a6a-47d6-a450-0733844e5965'::uuid else active_admin end;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',(jsonb_build_object('sub',actor,'role','authenticated','is_anonymous',scenario='anonymous_admin','user_metadata',jsonb_build_object('role','admin'))||case when scenario='revoked_admin_session' then jsonb_build_object('session_id',gen_random_uuid()) else '{}'::jsonb end)::text,true);
  execute 'set local role authenticated';
  expected:=scenario='active_admin' or (scenario='revoked_admin_session' and not hardened);
  for f in select * from (values
   ('merge clients','select public.merge_clients(null,null,''EDDY QA guard only'')','P0002'),
   ('preview merge','select public.preview_client_merge(null,null)','P0002'),
   ('resolve client','select public.create_or_resolve_client(null)','22023'),
   ('create client contact','select public.create_client_with_admin_contact(''{}''::jsonb,''{}''::jsonb)','22023'),
   ('sale event handoff','select public.create_commercial_handoff(null,''EDDY QA guard only'')','22023'),
   ('finalize request conversion','select public.finalize_event_request_conversion(null,null,null)','P0001')
  ) x(name,sql,allowed_validation_code) loop
   code:=null;
   begin execute f.sql;exception when others then get stacked diagnostics code=returned_sqlstate;end;
   if expected then
    if code is distinct from f.allowed_validation_code then raise exception 'Expected input validation after permitted authority: %, %, %',scenario,f.name,code;end if;
   elsif code is distinct from '42501' then raise exception 'Unauthorized commercial delegate reached body: %, %, %',scenario,f.name,code;
   end if;
   insert into commercial_access_results values(scenario||': '||f.name||' authority checked without business mutation',true);
  end loop;
  select count(*) into n from public.get_lead_conversion_deals(lead_fixture);
  if (n>0) is distinct from expected then raise exception 'Unexpected conversion deal visibility for %',scenario;end if;
  insert into commercial_access_results values(scenario||': conversion deal read checked',true);
  execute 'reset role';
 end loop;
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 execute 'set local role service_role';
 for f in select * from (values
  ('service client resolution','select public.create_or_resolve_client(null)','22023'),
  ('service client/contact creation','select public.create_client_with_admin_contact(''{}''::jsonb,''{}''::jsonb)','22023'),
  ('service commercial handoff','select public.create_commercial_handoff(null,''EDDY QA guard only'')','22023')
 )x(name,sql,allowed_validation_code) loop
  code:=null;
  begin execute f.sql;exception when others then get stacked diagnostics code=returned_sqlstate;end;
  if code is distinct from f.allowed_validation_code then raise exception 'Trusted service path changed: %, %',f.name,code;end if;
  insert into commercial_access_results values(f.name||' retains authority; input validation only',true);
 end loop;
 execute 'reset role';
end $commercial$;
select * from commercial_access_results order by test;
rollback;
