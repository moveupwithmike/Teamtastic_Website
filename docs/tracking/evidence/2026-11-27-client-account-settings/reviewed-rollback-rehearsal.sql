begin;
-- Client profile authority only. Existing staff/server authority and RLS/grants remain unchanged.
do $source_guard$ declare actual text;begin
 select md5(jsonb_build_object('policies',(select jsonb_agg(to_jsonb(p) order by tablename,policyname) from pg_policies p where schemaname='public' and tablename in ('clients','client_contacts')),'triggers',(select jsonb_agg(jsonb_build_object('table',tgrelid::regclass::text,'name',tgname,'definition',pg_get_triggerdef(oid)) order by tgrelid::regclass::text,tgname) from pg_trigger where tgrelid in ('public.clients'::regclass,'public.client_contacts'::regclass) and not tgisinternal),'table_acl',(select jsonb_agg(jsonb_build_object('table',oid::regclass::text,'acl',relacl,'rls',relrowsecurity) order by oid::regclass::text) from pg_class where oid in ('public.clients'::regclass,'public.client_contacts'::regclass)))::text) into actual;
 if actual<>'6794f45746ce593bc074b2c6031c5f61' or to_regprocedure('private.guard_client_contact_profile_fields()') is not null or to_regprocedure('private.guard_client_account_profile_fields()') is not null then raise exception 'Client profile authority changed since review; refresh this repair';end if;
end;$source_guard$;

create function private.guard_client_contact_profile_fields()
returns trigger language plpgsql security invoker set search_path=''
as $guard$
begin
 -- Trusted server functions and service operations retain their existing authority.
 if current_user not in ('authenticated','anon') then return new;end if;
 if (select auth.uid()) is null then raise exception 'Sign-in required' using errcode='42501';end if;
 if exists(select 1 from public.users where id=(select auth.uid()) and role='admin' and active) then return new;end if;
 if old.user_id is distinct from (select auth.uid())
    or (to_jsonb(new)-array['name','phone','updated_at']) is distinct from (to_jsonb(old)-array['name','phone','updated_at']) then
  raise exception 'Only your name and phone can be changed here' using errcode='42501';
 end if;
 return new;
end;
$guard$;
revoke all on function private.guard_client_contact_profile_fields() from public,anon,authenticated,service_role;
create trigger a_guard_client_contact_profile_fields before update on public.client_contacts for each row execute function private.guard_client_contact_profile_fields();

create function private.guard_client_account_profile_fields()
returns trigger language plpgsql security invoker set search_path=''
as $guard$
begin
 if current_user not in ('authenticated','anon') then return new;end if;
 if (select auth.uid()) is null then raise exception 'Sign-in required' using errcode='42501';end if;
 if exists(select 1 from public.users where id=(select auth.uid()) and role='admin' and active) then return new;end if;
 if not exists(select 1 from public.client_contacts where user_id=(select auth.uid()) and client_id=old.id and portal_role='client_admin')
    or (to_jsonb(new)-array['name','primary_contact_name','primary_contact_phone','billing_email','branding_config','logo_url','updated_at']) is distinct from (to_jsonb(old)-array['name','primary_contact_name','primary_contact_phone','billing_email','branding_config','logo_url','updated_at']) then
  raise exception 'Only organization contact and branding details can be changed here' using errcode='42501';
 end if;
 return new;
end;
$guard$;
revoke all on function private.guard_client_account_profile_fields() from public,anon,authenticated,service_role;
create trigger a_guard_client_account_profile_fields before update on public.clients for each row execute function private.guard_client_account_profile_fields();

-- Forward rollback plan. Approval required; removes only these exact reviewed guards.
do $$begin assert md5((select prosrc from pg_proc where oid='private.guard_client_contact_profile_fields()'::regprocedure))='edf0b67b01d065a4f043a6b5635a3ad1' and md5((select prosrc from pg_proc where oid='private.guard_client_account_profile_fields()'::regprocedure))='8a715408a7f0c60761952efc173933e8','Profile guard source changed since review';end $$;
drop trigger a_guard_client_contact_profile_fields on public.client_contacts;
drop trigger a_guard_client_account_profile_fields on public.clients;
drop function private.guard_client_contact_profile_fields();
drop function private.guard_client_account_profile_fields();

select md5(jsonb_build_object('policies',(select jsonb_agg(to_jsonb(p) order by tablename,policyname) from pg_policies p where schemaname='public' and tablename in ('clients','client_contacts')),'triggers',(select jsonb_agg(jsonb_build_object('table',tgrelid::regclass::text,'name',tgname,'definition',pg_get_triggerdef(oid)) order by tgrelid::regclass::text,tgname) from pg_trigger where tgrelid in ('public.clients'::regclass,'public.client_contacts'::regclass) and not tgisinternal),'table_acl',(select jsonb_agg(jsonb_build_object('table',oid::regclass::text,'acl',relacl,'rls',relrowsecurity) order by oid::regclass::text) from pg_class where oid in ('public.clients'::regclass,'public.client_contacts'::regclass)))::text) as source_hash;
rollback;

