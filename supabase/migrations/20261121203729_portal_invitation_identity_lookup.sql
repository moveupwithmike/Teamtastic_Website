-- Avoid listing the entire Auth directory just to deliver one client invitation.
create or replace function private.portal_invitation_auth_user(p_invitation_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if (select auth.role()) is distinct from 'service_role' then raise exception 'Service invitation access required' using errcode='42501';end if;
 if not exists(select 1 from public.portal_invitations where id=p_invitation_id and status='sending') then raise exception 'Active invitation required' using errcode='22023';end if;
 select u.id into result from public.portal_invitations i join public.client_contacts c on c.id=i.client_contact_id join auth.users u on lower(trim(u.email))=lower(trim(c.email)) where i.id=p_invitation_id;
 return result;
end $$;
revoke all on function private.portal_invitation_auth_user(uuid) from public,anon,authenticated;
grant execute on function private.portal_invitation_auth_user(uuid) to service_role;
create or replace function public.get_portal_invitation_auth_user(p_invitation_id uuid)
returns uuid language sql security invoker set search_path='' as $$select private.portal_invitation_auth_user(p_invitation_id)$$;
revoke all on function public.get_portal_invitation_auth_user(uuid) from public,anon,authenticated;
grant execute on function public.get_portal_invitation_auth_user(uuid) to service_role;
