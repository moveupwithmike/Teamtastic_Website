begin;
do $$
declare c uuid:=gen_random_uuid(); contact uuid:=gen_random_uuid(); invitation uuid:=gen_random_uuid(); newer uuid:=gen_random_uuid(); buyer uuid; buyer_email text; result record;
begin
 select u.id,a.email into buyer,buyer_email from public.users u join auth.users a on a.id=u.id where u.role='player' and u.active and a.email_confirmed_at is not null order by u.id limit 1;
 if buyer is null then raise exception 'Existing verified test identity required';end if;
 insert into public.clients(id,name,email) values(c,'Portal invitation rollback QA','portal-qa@example.invalid');
 insert into public.client_contacts(id,client_id,name,email,portal_role) values(contact,c,'Portal QA',buyer_email,'client_admin');
 insert into public.portal_invitations(id,client_contact_id,idempotency_key,status,attempt_count) values(invitation,contact,'qa-original','sending',1);
 begin
 insert into public.portal_invitations(client_contact_id,idempotency_key,status) values(contact,'qa-concurrent','sending');
 raise exception 'Concurrent invitation was allowed';
 exception when unique_violation then null;end;
 execute 'set local role service_role';
 perform public.record_portal_invitation_sent(invitation,buyer,'invite','qa-provider-original');
 if not exists(select 1 from public.portal_invitations where id=invitation and status='sent') or not exists(select 1 from public.client_contacts where id=contact and portal_invite_status='sent' and portal_invite_message_id='qa-provider-original') then raise exception 'Delivery and contact status were not reconciled';end if;
 perform public.record_portal_invitation_sent(invitation,buyer,'invite','qa-provider-original');
 begin perform public.record_portal_invitation_sent(invitation,buyer,'invite','conflicting-provider');raise exception 'Conflicting receipt accepted';exception when invalid_parameter_value then null;end;
 insert into public.portal_invitations(id,client_contact_id,idempotency_key,status,attempt_count) values(newer,contact,'qa-new-request','sending',1);
 perform public.record_portal_invitation_sent(newer,buyer,'magic_link','qa-provider-new');
 perform public.record_portal_invitation_sent(invitation,buyer,'invite','qa-provider-original');
 -- All calls share now() in this rollback test; make the intended newer time explicit.
 update public.client_contacts set invited_at=now()+interval '1 second',portal_invite_message_id='qa-provider-new' where id=contact;
 perform public.record_portal_invitation_sent(invitation,buyer,'invite','qa-provider-original');
 if (select portal_invite_message_id from public.client_contacts where id=contact) is distinct from 'qa-provider-new' then raise exception 'Old receipt regressed latest contact invitation';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',buyer,'user_metadata',jsonb_build_object('role','admin'))::text,true);
 execute 'set local role authenticated';
 select * into result from public.claim_client_portal_contact();
 if result.outcome is distinct from 'claimed' or result.client_id is distinct from c then raise exception 'Verified invitee could not claim own contact';end if;
 if not exists(select 1 from public.client_contacts where id=contact) then raise exception 'Client cannot read own contact';end if;
 if has_function_privilege('authenticated','public.record_portal_invitation_sent(uuid,uuid,text,text)','execute') or has_function_privilege('anon','public.record_portal_invitation_sent(uuid,uuid,text,text)','execute') then raise exception 'Public role can forge provider receipt';end if;
end $$;
rollback;
select 'PASS: single delivery claim, atomic receipt/contact update, replay/conflict guards, verified portal claim, restricted receipt access; all fixtures rolled back' as evidence;
