-- Only one unresolved delivery may generate a client sign-in link at a time.
create unique index portal_invitations_one_sending_contact on public.portal_invitations(client_contact_id) where status='sending';

create or replace function public.record_portal_invitation_sent(p_invitation_id uuid,p_auth_user_id uuid,p_delivery_kind text,p_provider_message_id text)
returns void language plpgsql security invoker set search_path='' as $$
declare invitation public.portal_invitations%rowtype;
begin
  if nullif(trim(p_provider_message_id),'') is null or p_auth_user_id is null or p_delivery_kind is null or p_delivery_kind not in ('invite','magic_link') then raise exception 'Valid invitation receipt required' using errcode='22023'; end if;
  select * into invitation from public.portal_invitations where id=p_invitation_id for update;
  if not found or invitation.status not in ('sending','sent') then raise exception 'Invitation is not in delivery' using errcode='22023'; end if;
  if invitation.provider_message_id is not null and invitation.provider_message_id<>p_provider_message_id then raise exception 'Conflicting invitation provider receipt' using errcode='22023'; end if;
  update public.portal_invitations set status='sent',auth_user_id=p_auth_user_id,delivery_kind=p_delivery_kind,provider_message_id=p_provider_message_id,last_error=null,sent_at=coalesce(sent_at,now()),updated_at=now() where id=p_invitation_id;
  update public.client_contacts set portal_invite_status='sent',portal_invite_attempts=(select coalesce(sum(attempt_count),0) from public.portal_invitations where client_contact_id=invitation.client_contact_id),portal_invite_message_id=p_provider_message_id,portal_invite_error=null,invited_at=coalesce(invitation.sent_at,now()),updated_at=now() where id=invitation.client_contact_id and (invited_at is null or invited_at<=coalesce(invitation.sent_at,now()));
  if not exists(select 1 from public.client_contacts where id=invitation.client_contact_id) then raise exception 'Client contact missing' using errcode='P0002'; end if;
end $$;
revoke all on function public.record_portal_invitation_sent(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_portal_invitation_sent(uuid,uuid,text,text) to service_role;
