create schema private;
create schema auth;
grant usage on schema private,auth to authenticated;
create table public.users(id uuid primary key,active bool, role text);
create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('qa.sid',true),'is_anonymous',current_setting('qa.anonymous',true))$$;
create function auth.role() returns text language sql stable as $$select 'authenticated'::text$$;
CREATE OR REPLACE FUNCTION private.has_active_auth_session()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_session_text text := nullif((select auth.jwt()->>'session_id'), '');
  v_session_id uuid;
begin
  if (select auth.role()) = 'service_role' then return true; end if;
  if v_uid is null then return false; end if;
  -- Direct database test/maintenance connections already hold database
  -- credentials and do not carry PostgREST JWT session claims. Browser/API
  -- traffic always arrives through the authenticator role and must present a
  -- live session_id.
  if v_session_text is null then return session_user <> 'authenticator'; end if;
  begin
    v_session_id := v_session_text::uuid;
  exception when invalid_text_representation then
    return false;
  end;

  return exists (
    select 1
    from auth.sessions s
    where s.id = v_session_id
      and s.user_id = v_uid
      and (s.not_after is null or s.not_after > now())
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION private.has_backoffice_role(p_roles text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (select auth.uid()) is not null
    and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) is false
    and exists (
      select 1
      from public.users u
      where u.id = (select auth.uid())
        and u.active
        and u.role = any(p_roles)
    );
$function$
;
CREATE OR REPLACE FUNCTION private.website_portal_identity_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null
  and coalesce((auth.jwt()->>'is_anonymous')::boolean,false) is false
  and private.has_active_auth_session()
  and exists(select 1 from public.users u where u.id=auth.uid() and u.active is true)
$function$
;
CREATE OR REPLACE FUNCTION private.guard_client_contact_profile_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION private.guard_client_account_profile_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$
;
create policy "Admins manage client contacts" on public.client_contacts for ALL to authenticated using ((private.has_backoffice_role(ARRAY['admin'::text]) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed))) with check ((private.has_backoffice_role(ARRAY['admin'::text]) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed)));
create policy "Client contacts can read themselves" on public.client_contacts for SELECT to authenticated using (((( SELECT auth.uid() AS uid) = user_id) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed)));
create policy "Client contacts can update their own contact row" on public.client_contacts for UPDATE to authenticated using (((( SELECT auth.uid() AS uid) = user_id) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed))) with check (((( SELECT auth.uid() AS uid) = user_id) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed)));
create policy "Allow admin manage clients" on public.clients for ALL to authenticated using ((private.has_backoffice_role(ARRAY['admin'::text]) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed))) with check ((private.has_backoffice_role(ARRAY['admin'::text]) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed)));
create policy "Client admins can update their own client" on public.clients for UPDATE to authenticated using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.portal_role = 'client_admin'::text)))) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed))) with check (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.portal_role = 'client_admin'::text)))) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed)));
create policy "Client contacts can read their client" on public.clients for SELECT to authenticated using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid))))) AND ( SELECT private.website_portal_identity_allowed() AS website_portal_identity_allowed)));
CREATE TRIGGER a_guard_client_account_profile_fields BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION private.guard_client_account_profile_fields();
CREATE TRIGGER a_guard_client_contact_profile_fields BEFORE UPDATE ON public.client_contacts FOR EACH ROW EXECUTE FUNCTION private.guard_client_contact_profile_fields();
