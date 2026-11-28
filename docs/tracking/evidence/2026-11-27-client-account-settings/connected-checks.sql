begin;
create temp table qa_profile_state(foreign_client uuid,config_hash text,acl_hash text);
create temp table qa_profile_result(value jsonb);
do $$declare f uuid:=gen_random_uuid();begin
 assert (select role='client' and active from public.users where id='d4bfd73d-7a6a-47d6-a450-0733844e5965'),'QA role mismatch';
 assert (select client_id='e774783d-1f4b-4205-a41a-2879faa63cfe' and portal_role='organizer' from public.client_contacts where id='612b8972-6e4f-4d15-8b71-459c91b9a389'),'QA contact mismatch';
 insert into public.clients(id,name,email) values(f,'EDDY QA account isolation','eddy-account-'||f||'@example.invalid');
 insert into qa_profile_state select f,md5(jsonb_agg(to_jsonb(s) order by id)::text),(select md5(jsonb_agg(jsonb_build_object('table',oid::regclass::text,'acl',relacl) order by oid::regclass::text)::text) from pg_class where oid in ('public.clients'::regclass,'public.client_contacts'::regclass)) from public.system_config s;
end $$;
-- APPLY_CANDIDATE_HERE
set local request.jwt.claim.sub='d4bfd73d-7a6a-47d6-a450-0733844e5965';
set local request.jwt.claims='{"sub":"d4bfd73d-7a6a-47d6-a450-0733844e5965","role":"authenticated"}';
do $$declare f uuid;own_saved boolean;role_denied boolean:=false;client_denied boolean:=false;email_denied boolean:=false;foreign_denied boolean;affected integer;begin
 select foreign_client into f from qa_profile_state;
 execute 'set local role authenticated';
 update public.client_contacts set name='EDDY QA temporary name',phone='5550100' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
 get diagnostics affected=row_count;own_saved:=affected=1;
 begin update public.client_contacts set portal_role='client_admin' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';exception when insufficient_privilege then role_denied:=true;end;
 begin update public.client_contacts set client_id=f where id='612b8972-6e4f-4d15-8b71-459c91b9a389';exception when insufficient_privilege then client_denied:=true;end;
 begin update public.client_contacts set email='eddy-account-other@example.invalid' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';exception when insufficient_privilege then email_denied:=true;end;
 update public.clients set billing_email='eddy-account-billing@example.invalid' where id=f;get diagnostics affected=row_count;foreign_denied:=affected=0;
 execute 'reset role';
 insert into qa_profile_result values(jsonb_build_object('own_name_phone_save_works',own_saved,'role_change_denied',role_denied,'client_relink_denied',client_denied,'email_identity_change_denied',email_denied,'foreign_billing_change_denied',foreign_denied,'controls_unchanged',(select config_hash=(select md5(jsonb_agg(to_jsonb(s) order by id)::text) from public.system_config s) from qa_profile_state)));
end $$;
-- Legitimate client administrator profile/branding versus server-owned plan fields.
update public.client_contacts set client_id='e774783d-1f4b-4205-a41a-2879faa63cfe',portal_role='client_admin',email='accendollc+eddy-client-1126@gmail.com' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
do $$declare plan_denied boolean:=false;credit_denied boolean:=false;feature_denied boolean:=false;org_ok boolean:=false;staff_ok boolean:=false;begin
 execute 'set local role authenticated';
 update public.clients set name='EDDY QA organization',billing_email='qa@example.invalid',branding_config='{"primary_color":"#9333ea"}',logo_url=null where id='e774783d-1f4b-4205-a41a-2879faa63cfe';org_ok:=found;
 begin update public.clients set subscription_tier=case when subscription_tier='Standard' then 'Premium' else 'Standard' end where id='e774783d-1f4b-4205-a41a-2879faa63cfe';exception when insufficient_privilege then plan_denied:=true;end;
 begin update public.clients set ai_credits_limit=coalesce(ai_credits_limit,0)+1 where id='e774783d-1f4b-4205-a41a-2879faa63cfe';exception when insufficient_privilege then credit_denied:=true;end;
 begin update public.clients set custom_branding_enabled=not coalesce(custom_branding_enabled,false) where id='e774783d-1f4b-4205-a41a-2879faa63cfe';exception when insufficient_privilege then feature_denied:=true;end;
 execute 'reset role';
 update public.users set role='admin' where id='d4bfd73d-7a6a-47d6-a450-0733844e5965';execute 'set local role authenticated';
 update public.client_contacts set portal_role='viewer' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';staff_ok:=found;
 update public.clients set ai_credits_limit=coalesce(ai_credits_limit,0)+1 where id='e774783d-1f4b-4205-a41a-2879faa63cfe';staff_ok:=staff_ok and found;
 execute 'reset role';update public.users set role='client' where id='d4bfd73d-7a6a-47d6-a450-0733844e5965';
 update qa_profile_result set value=value||jsonb_build_object('client_admin_profile_and_branding_work',org_ok,'client_plan_change_denied',plan_denied,'client_credit_change_denied',credit_denied,'client_feature_activation_denied',feature_denied,'authorized_staff_authority_preserved',staff_ok);
end $$;
update qa_profile_result set value=value||jsonb_build_object('table_grants_unchanged',(select acl_hash=(select md5(jsonb_agg(jsonb_build_object('table',oid::regclass::text,'acl',relacl) order by oid::regclass::text)::text) from pg_class where oid in ('public.clients'::regclass,'public.client_contacts'::regclass)) from qa_profile_state));
do $$declare fn oid;r text;begin
 if to_regprocedure('private.guard_client_contact_profile_fields()') is not null then
  assert (select count(*)=2 and bool_and(not prosecdef and proconfig=array['search_path=""'] and pg_get_userbyid(proowner)='postgres') from pg_proc where oid in ('private.guard_client_contact_profile_fields()'::regprocedure,'private.guard_client_account_profile_fields()'::regprocedure)),'Guard security mode/search path/owner mismatch';
  for fn in select oid from pg_proc where oid in ('private.guard_client_contact_profile_fields()'::regprocedure,'private.guard_client_account_profile_fields()'::regprocedure) loop
   foreach r in array array['anon','authenticated','service_role'] loop assert not has_function_privilege(r,fn,'execute'),'Guard routine exposed';end loop;
  end loop;
 end if;
end $$;
select value as checks from qa_profile_result;
rollback;
