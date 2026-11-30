-- Website/client access guards only. No gameplay body, host policy, sender, Stripe or provider changes.

do $source_guard$ begin

if to_regprocedure('private.website_portal_identity_allowed()') is not null or to_regprocedure('private.guard_website_client_row_identity()') is not null then raise exception 'Website access helpers already exist; refresh source';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_experience_proposals' and policyname='Admins manage experience proposals' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ''admin''::text))))' and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ''admin''::text))))') then raise exception 'Policy source changed: %', 'event_experience_proposals:Admins manage experience proposals';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_experience_proposals' and policyname='Client contacts read their experience proposals' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM (events e
     JOIN client_contacts cc ON ((cc.client_id = e.client_id)))
  WHERE ((e.id = event_experience_proposals.event_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'event_experience_proposals:Client contacts read their experience proposals';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='booking_change_requests' and policyname='Admins manage booking change requests' and qual is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])' and with_check is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])') then raise exception 'Policy source changed: %', 'booking_change_requests:Admins manage booking change requests';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='booking_change_requests' and policyname='Client contacts view their booking change requests' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = booking_change_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'booking_change_requests:Client contacts view their booking change requests';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='booking_change_requests' and policyname='Client organizers create booking change requests' and qual is not distinct from NULL and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = booking_change_requests.event_id)))
  WHERE ((cc.id = booking_change_requests.requested_by_contact_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = booking_change_requests.client_id) AND (e.client_id = booking_change_requests.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])))))') then raise exception 'Policy source changed: %', 'booking_change_requests:Client organizers create booking change requests';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='client_saved_event_packages' and policyname='Admins manage saved event packages' and qual is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])' and with_check is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])') then raise exception 'Policy source changed: %', 'client_saved_event_packages:Admins manage saved event packages';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='client_saved_event_packages' and policyname='Client contacts view their saved event packages' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'client_saved_event_packages:Client contacts view their saved event packages';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='client_saved_event_packages' and policyname='Client organizers create saved event packages' and qual is not distinct from NULL and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.id = client_saved_event_packages.created_by_contact_id) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])))))') then raise exception 'Policy source changed: %', 'client_saved_event_packages:Client organizers create saved event packages';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='client_saved_event_packages' and policyname='Client organizers delete saved event packages' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'client_saved_event_packages:Client organizers delete saved event packages';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='client_saved_event_packages' and policyname='Client organizers update saved event packages' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])))))' and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])))))') then raise exception 'Policy source changed: %', 'client_saved_event_packages:Client organizers update saved event packages';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_attendees' and policyname='Admins manage event attendees' and qual is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])' and with_check is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])') then raise exception 'Policy source changed: %', 'event_attendees:Admins manage event attendees';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_attendees' and policyname='Client contacts view their event attendees' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (e.client_id = event_attendees.client_id))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'event_attendees:Client contacts view their event attendees';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_attendees' and policyname='Client organizers create event attendees' and qual is not distinct from NULL and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.id = event_attendees.created_by_contact_id) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])) AND (e.client_id = event_attendees.client_id))))') then raise exception 'Policy source changed: %', 'event_attendees:Client organizers create event attendees';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_attendees' and policyname='Client organizers delete event attendees' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'event_attendees:Client organizers delete event attendees';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_attendees' and policyname='Client organizers update event attendees' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])))))' and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])) AND (e.client_id = event_attendees.client_id))))') then raise exception 'Policy source changed: %', 'event_attendees:Client organizers update event attendees';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_feedback' and policyname='Admins can read event feedback' and qual is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'event_feedback:Admins can read event feedback';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_requests' and policyname='Admins manage event requests' and qual is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])' and with_check is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])') then raise exception 'Policy source changed: %', 'event_requests:Admins manage event requests';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_requests' and policyname='Client contacts can create event requests for their client' and qual is not distinct from NULL and with_check is not distinct from '((COALESCE(((auth.jwt() ->> ''is_anonymous''::text))::boolean, false) IS FALSE) AND (status = ''pending''::text) AND (converted_event_id IS NULL) AND (deal_id IS NULL) AND (EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = event_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND ((event_requests.requested_by_contact_id IS NULL) OR (event_requests.requested_by_contact_id = cc.id))))))') then raise exception 'Policy source changed: %', 'event_requests:Client contacts can create event requests for their client';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_requests' and policyname='Client contacts can view their own event requests' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = event_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'event_requests:Client contacts can view their own event requests';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='client_contacts' and policyname='Admins manage client contacts' and qual is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])' and with_check is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])') then raise exception 'Policy source changed: %', 'client_contacts:Admins manage client contacts';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='client_contacts' and policyname='Client contacts can read themselves' and qual is not distinct from '(( SELECT auth.uid() AS uid) = user_id)' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'client_contacts:Client contacts can read themselves';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='client_contacts' and policyname='Client contacts can update their own contact row' and qual is not distinct from '(( SELECT auth.uid() AS uid) = user_id)' and with_check is not distinct from '(( SELECT auth.uid() AS uid) = user_id)') then raise exception 'Policy source changed: %', 'client_contacts:Client contacts can update their own contact row';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_communications' and policyname='Admins manage event communications' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ''admin''::text))))' and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ''admin''::text))))') then raise exception 'Policy source changed: %', 'event_communications:Admins manage event communications';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_communications' and policyname='Client contacts view event communications' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'event_communications:Client contacts view event communications';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_communications' and policyname='Client organizers cancel scheduled communications' and qual is not distinct from '((status = ''scheduled''::text) AND (EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text]))))))' and with_check is not distinct from '((status = ''cancelled''::text) AND (EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_communications.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])) AND (e.client_id = event_communications.client_id)))))') then raise exception 'Policy source changed: %', 'event_communications:Client organizers cancel scheduled communications';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='event_communications' and policyname='Client organizers schedule event communications' and qual is not distinct from NULL and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_communications.event_id)))
  WHERE ((cc.id = event_communications.created_by_contact_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY[''client_admin''::text, ''organizer''::text])) AND (e.client_id = event_communications.client_id) AND (NOT (EXISTS ( SELECT 1
           FROM unnest(event_communications.recipients) recipient(recipient)
          WHERE (NOT (EXISTS ( SELECT 1
                   FROM event_attendees ea
                  WHERE ((ea.event_id = event_communications.event_id) AND (lower(ea.email) = lower(recipient.recipient))))))))))))') then raise exception 'Policy source changed: %', 'event_communications:Client organizers schedule event communications';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='clients' and policyname='Allow admin manage clients' and qual is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])' and with_check is not distinct from 'private.has_backoffice_role(ARRAY[''admin''::text])') then raise exception 'Policy source changed: %', 'clients:Allow admin manage clients';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='clients' and policyname='Client admins can update their own client' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.portal_role = ''client_admin''::text))))' and with_check is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.portal_role = ''client_admin''::text))))') then raise exception 'Policy source changed: %', 'clients:Client admins can update their own client';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='clients' and policyname='Client contacts can read their client' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'clients:Client contacts can read their client';end if;

if not exists(select 1 from pg_policies where schemaname='public' and tablename='events' and policyname='Client contacts can read their events' and qual is not distinct from '(EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = events.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))' and with_check is not distinct from NULL) then raise exception 'Policy source changed: %', 'events:Client contacts can read their events';end if;

if md5(pg_get_functiondef('private.claim_client_portal_contact_impl()'::regprocedure))<>'92068bb1c78a86b824bff39e2974568f' then raise exception 'Function source changed: %', 'private.claim_client_portal_contact_impl()';end if;

if md5(pg_get_functiondef('private.client_portal_summary()'::regprocedure))<>'fb3b11a2405e29efd7c4cb7a7e3965f8' then raise exception 'Function source changed: %', 'private.client_portal_summary()';end if;

if md5(pg_get_functiondef('private.get_client_portal_proposals()'::regprocedure))<>'c0697acfe24769089d482465893aeb4b' then raise exception 'Function source changed: %', 'private.get_client_portal_proposals()';end if;

if md5(pg_get_functiondef('private.resolve_booking_change_request(uuid,text)'::regprocedure))<>'4b409e82923ae44bb279ff3c8cb5f22f' then raise exception 'Function source changed: %', 'private.resolve_booking_change_request(uuid,text)';end if;

if md5(pg_get_functiondef('public.list_client_recommendation_templates(integer)'::regprocedure))<>'753a9dd0cba4b45056f26d9c9f430cfe' then raise exception 'Function source changed: %', 'list_client_recommendation_templates(integer)';end if;

if md5(pg_get_functiondef('public.duplicate_client_event(uuid,text,timestamp with time zone)'::regprocedure))<>'5d205f55673c45147096f23ba209bcbe' then raise exception 'Function source changed: %', 'duplicate_client_event(uuid,text,timestamp with time zone)';end if;

if md5(pg_get_functiondef('public.get_client_event_recap(uuid)'::regprocedure))<>'0c0521ea7f3d271c7be24607ad56a755' then raise exception 'Function source changed: %', 'get_client_event_recap(uuid)';end if;

if md5(pg_get_functiondef('public.get_client_event_feedback_summaries(uuid[])'::regprocedure))<>'87a7310f6a3f0c0d65bf3276a08c8cd9' then raise exception 'Function source changed: %', 'get_client_event_feedback_summaries(uuid[])';end if;

if md5(pg_get_functiondef('public.respond_to_experience_proposal(uuid,text,text)'::regprocedure))<>'1ca2514fbefa39adf2c8ca2b7ab5aa8c' then raise exception 'Function source changed: %', 'respond_to_experience_proposal(uuid,text,text)';end if;

end;$source_guard$;


create function private.website_portal_identity_allowed()
returns boolean language sql stable security definer set search_path=''
as $identity$
 select auth.uid() is not null
  and coalesce((auth.jwt()->>'is_anonymous')::boolean,false) is false
  and private.has_active_auth_session()
  and exists(select 1 from public.users u where u.id=auth.uid() and u.active is true)
$identity$;
revoke all on function private.website_portal_identity_allowed() from public,anon;
grant execute on function private.website_portal_identity_allowed() to authenticated,service_role;

create function private.guard_website_client_row_identity()
returns trigger language plpgsql security invoker set search_path=''
as $attribution$
begin
 if current_user not in ('authenticated','anon') then return new;end if;
 if private.website_portal_identity_allowed() and private.has_backoffice_role(array['admin']) then return new;end if;
 if not private.website_portal_identity_allowed() or new.id is distinct from old.id or new.client_id is distinct from old.client_id or new.created_by_contact_id is distinct from old.created_by_contact_id then
  raise exception 'Client, record identity and original creator are managed by Teamtastic' using errcode='42501';
 end if;
 return new;
end;
$attribution$;
revoke all on function private.guard_website_client_row_identity() from public,anon,authenticated,service_role;
create trigger guard_website_package_identity before update on public.client_saved_event_packages for each row execute function private.guard_website_client_row_identity();
create trigger guard_website_attendee_identity before update on public.event_attendees for each row execute function private.guard_website_client_row_identity();


alter policy "Admins manage experience proposals" on public."event_experience_proposals" using (((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) and (select private.website_portal_identity_allowed())) with check (((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts read their experience proposals" on public."event_experience_proposals" using (((EXISTS ( SELECT 1
   FROM (events e
     JOIN client_contacts cc ON ((cc.client_id = e.client_id)))
  WHERE ((e.id = event_experience_proposals.event_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))) and (select private.website_portal_identity_allowed()));

alter policy "Admins manage booking change requests" on public."booking_change_requests" using ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed())) with check ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts view their booking change requests" on public."booking_change_requests" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = booking_change_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))) and (select private.website_portal_identity_allowed()));

alter policy "Client organizers create booking change requests" on public."booking_change_requests" with check (((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = booking_change_requests.event_id)))
  WHERE ((cc.id = booking_change_requests.requested_by_contact_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = booking_change_requests.client_id) AND (e.client_id = booking_change_requests.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) and (select private.website_portal_identity_allowed()) and status='pending' and resolved_at is null and resolved_by is null);

alter policy "Admins manage saved event packages" on public."client_saved_event_packages" using ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed())) with check ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts view their saved event packages" on public."client_saved_event_packages" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id))))) and (select private.website_portal_identity_allowed()));

alter policy "Client organizers create saved event packages" on public."client_saved_event_packages" with check (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.id = client_saved_event_packages.created_by_contact_id) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) and (select private.website_portal_identity_allowed()) and (source_event_id is null or exists(select 1 from public.events e where e.id=client_saved_event_packages.source_event_id and e.client_id=client_saved_event_packages.client_id)));

alter policy "Client organizers delete saved event packages" on public."client_saved_event_packages" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) and (select private.website_portal_identity_allowed()));

alter policy "Client organizers update saved event packages" on public."client_saved_event_packages" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) and (select private.website_portal_identity_allowed())) with check (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) and (select private.website_portal_identity_allowed()) and (source_event_id is null or exists(select 1 from public.events e where e.id=client_saved_event_packages.source_event_id and e.client_id=client_saved_event_packages.client_id)));

alter policy "Admins manage event attendees" on public."event_attendees" using ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed())) with check ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts view their event attendees" on public."event_attendees" using (((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (e.client_id = event_attendees.client_id))))) and (select private.website_portal_identity_allowed()));

alter policy "Client organizers create event attendees" on public."event_attendees" with check (((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.id = event_attendees.created_by_contact_id) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])) AND (e.client_id = event_attendees.client_id))))) and (select private.website_portal_identity_allowed()));

alter policy "Client organizers delete event attendees" on public."event_attendees" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) and (select private.website_portal_identity_allowed()));

alter policy "Client organizers update event attendees" on public."event_attendees" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) and (select private.website_portal_identity_allowed())) with check (((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])) AND (e.client_id = event_attendees.client_id))))) and (select private.website_portal_identity_allowed()));

alter policy "Admins can read event feedback" on public."event_feedback" using ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed()));

alter policy "Admins manage event requests" on public."event_requests" using ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed())) with check ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts can create event requests for their client" on public."event_requests" with check ((((COALESCE(((auth.jwt() ->> 'is_anonymous'::text))::boolean, false) IS FALSE) AND (status = 'pending'::text) AND (converted_event_id IS NULL) AND (deal_id IS NULL) AND (EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = event_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND ((event_requests.requested_by_contact_id IS NULL) OR (event_requests.requested_by_contact_id = cc.id))))))) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts can view their own event requests" on public."event_requests" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = event_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))) and (select private.website_portal_identity_allowed()));

alter policy "Admins manage client contacts" on public."client_contacts" using ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed())) with check ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts can read themselves" on public."client_contacts" using (((( SELECT auth.uid() AS uid) = user_id)) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts can update their own contact row" on public."client_contacts" using (((( SELECT auth.uid() AS uid) = user_id)) and (select private.website_portal_identity_allowed())) with check (((( SELECT auth.uid() AS uid) = user_id)) and (select private.website_portal_identity_allowed()));

alter policy "Admins manage event communications" on public."event_communications" using (((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) and (select private.website_portal_identity_allowed())) with check (((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts view event communications" on public."event_communications" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id))))) and (select private.website_portal_identity_allowed()));

alter policy "Client organizers cancel scheduled communications" on public."event_communications" using ((((status = 'scheduled'::text) AND (EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text]))))))) and (select private.website_portal_identity_allowed())) with check ((((status = 'cancelled'::text) AND (EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_communications.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])) AND (e.client_id = event_communications.client_id)))))) and (select private.website_portal_identity_allowed()));

alter policy "Client organizers schedule event communications" on public."event_communications" with check (((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_communications.event_id)))
  WHERE ((cc.id = event_communications.created_by_contact_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])) AND (e.client_id = event_communications.client_id) AND (NOT (EXISTS ( SELECT 1
           FROM unnest(event_communications.recipients) recipient(recipient)
          WHERE (NOT (EXISTS ( SELECT 1
                   FROM event_attendees ea
                  WHERE ((ea.event_id = event_communications.event_id) AND (lower(ea.email) = lower(recipient.recipient))))))))))))) and (select private.website_portal_identity_allowed()));

alter policy "Allow admin manage clients" on public."clients" using ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed())) with check ((private.has_backoffice_role(ARRAY['admin'::text])) and (select private.website_portal_identity_allowed()));

alter policy "Client admins can update their own client" on public."clients" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.portal_role = 'client_admin'::text))))) and (select private.website_portal_identity_allowed())) with check (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.portal_role = 'client_admin'::text))))) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts can read their client" on public."clients" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))) and (select private.website_portal_identity_allowed()));

alter policy "Client contacts can read their events" on public."events" using (((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = events.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)))))) and (select private.website_portal_identity_allowed()));

CREATE OR REPLACE FUNCTION private.claim_client_portal_contact_impl()
 RETURNS TABLE(outcome text, contact_id uuid, client_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_count integer;
  v_contact public.client_contacts%rowtype;
begin
  if not private.website_portal_identity_allowed() then
    raise exception 'Active client or staff sign-in required' using errcode='42501';
  end if;
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select lower(trim(u.email))
  into v_email
  from auth.users u
  where u.id = v_user_id
    and u.email_confirmed_at is not null
    and nullif(trim(u.email), '') is not null;

  if v_email is null then
    raise exception 'A verified email address is required' using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('client_portal_claim:' || v_email, 0));

  select cc.* into v_contact
  from public.client_contacts cc
  where cc.user_id = v_user_id
  order by cc.created_at
  limit 1;
  if v_contact.id is not null then
    return query select 'already_claimed'::text, v_contact.id, v_contact.client_id;
    return;
  end if;

  if exists (
    select 1 from public.client_contacts cc
    where lower(trim(cc.email)) = v_email
      and cc.user_id is not null
      and cc.user_id <> v_user_id
  ) then
    insert into public.portal_access_claim_audit(auth_user_id, normalized_email, outcome)
    values (v_user_id, v_email, 'claimed_by_other');
    return query select 'claimed_by_other'::text, null::uuid, null::uuid;
    return;
  end if;

  select count(*) into v_count
  from public.client_contacts cc
  where lower(trim(cc.email)) = v_email and cc.user_id is null;

  if v_count = 0 then
    insert into public.portal_access_claim_audit(auth_user_id, normalized_email, outcome)
    values (v_user_id, v_email, 'no_match');
    return query select 'no_match'::text, null::uuid, null::uuid;
    return;
  elsif v_count > 1 then
    insert into public.portal_access_claim_audit(
      auth_user_id, normalized_email, outcome, matching_contact_count
    ) values (v_user_id, v_email, 'ambiguous', v_count);
    return query select 'ambiguous'::text, null::uuid, null::uuid;
    return;
  end if;

  update public.client_contacts cc
  set user_id = v_user_id,
      accepted_at = coalesce(cc.accepted_at, now()),
      updated_at = now()
  where lower(trim(cc.email)) = v_email and cc.user_id is null
  returning cc.* into v_contact;

  insert into public.portal_access_claim_audit(
    auth_user_id, normalized_email, outcome, matching_contact_count
  ) values (v_user_id, v_email, 'claimed', 1);
  return query select 'claimed'::text, v_contact.id, v_contact.client_id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.client_portal_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare contact public.client_contacts%rowtype; requests jsonb; payments jsonb:='[]';
begin
  if not private.website_portal_identity_allowed() then
    raise exception 'Active client or staff sign-in required' using errcode='42501';
  end if;
 if auth.uid() is null or not private.has_active_auth_session() then raise exception 'Client authentication required' using errcode='42501';end if;
 select * into strict contact from public.client_contacts where user_id=auth.uid();
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'status',r.status,'preferred_date',r.preferred_date,'preferred_time',r.preferred_time,'participants_count',r.participants_count,'duration_hours',r.duration_hours,'event_id',r.converted_event_id,'timezone',h.event_timezone) order by r.created_at desc),'[]') into requests
 from public.event_requests r left join public.commercial_handoffs h on h.event_request_id=r.id
 where r.client_id=contact.client_id and r.status not in ('converted');
 if contact.portal_role in ('client_admin','organizer') then
 with facts as (
 select d.id,d.event_id,coalesce(p.package_name,e.title,'Your event') title,d.outcome,e.status event_status,
   coalesce(q.currency,p.currency,d.currency,'usd') currency,
   case when q.source in ('office_proposal','client_portal_proposal') or q.payment_kind='full_payment' then q.quoted_total_cents::numeric/100 else p.price end total_amount,
   coalesce(paid.amount,0) amount_paid,greatest(coalesce(d.amount_refunded,0),0) amount_refunded,
   coalesce(paid.currency_count,0)>1 or (paid.currency is not null and lower(paid.currency)<>lower(coalesce(q.currency,p.currency,d.currency,'usd'))) currency_mismatch,
   q.status request_status,p.id proposal_id,p.expires_on,coalesce(q.amount_due_now_cents::numeric/100,round(p.price/2,2)) deposit_amount
 from public.deals d left join public.events e on e.id=d.event_id
 left join lateral(select * from public.proposals where deal_id=d.id and status in ('sent','approved','decision_pending','accepted') order by created_at desc,id limit 1)p on true
 left join lateral(select * from public.payment_requests where deal_id=d.id and status not in ('cancelled','expired') order by (status='paid') desc,created_at desc,id limit 1)q on true
 left join lateral(select sum(amount) amount,count(distinct lower(currency)) currency_count,min(lower(currency)) currency from public.deal_payments where deal_id=d.id)paid on true
 where d.client_id=contact.client_id
 ), labeled as (
 select *,case when currency_mismatch then 'review_required'
   when amount_refunded>0 then case when amount_refunded>=amount_paid then 'refunded' else 'partially_refunded' end
   when outcome='lost' or event_status='cancelled' then 'cancelled'
   when amount_paid>0 and total_amount is not null and amount_paid>=total_amount then 'paid'
   when amount_paid>0 then 'deposit_received'
   when request_status='paid' then 'processing'
   else 'awaiting_payment' end payment_status from facts
 ), deal_rows as (
 select jsonb_build_object('id',id,'deal_id',id,'event_id',event_id,'title',title,'currency',currency,'total_amount',case when currency_mismatch then null else total_amount end,
 'amount_paid',case when currency_mismatch then null else amount_paid end,'amount_refunded',amount_refunded,
 'remaining_amount',case when total_amount is not null and amount_refunded=0 and not currency_mismatch then greatest(total_amount-amount_paid,0) end,
 'status',payment_status,'proposal_id',proposal_id,'can_pay_deposit',payment_status='awaiting_payment' and proposal_id is not null and (expires_on is null or expires_on>=current_date),
 'deposit_amount',case when payment_status='awaiting_payment' then deposit_amount end) value from labeled
 ), direct_rows as (
 select jsonb_build_object('id',c.id,'deal_id',null,'event_id',c.event_id,'title',coalesce(e.title,'Event payment'),'currency',s.currency,
 'total_amount',case when s.payment_kind='full_payment' then s.amount_total::numeric/100 end,
 'amount_paid',s.amount_total::numeric/100,'amount_refunded',coalesce(refunds.amount,0)::numeric/100,
 'remaining_amount',case when s.payment_kind='full_payment' and coalesce(refunds.amount,0)=0 then 0 end,
 'status',case when coalesce(refunds.amount,0)>0 then case when refunds.amount>=s.amount_total then 'refunded' else 'partially_refunded' end when s.payment_kind='full_payment' then 'paid' else 'deposit_received' end,
 'proposal_id',null,'can_pay_deposit',false,'deposit_amount',null) value
 from public.client_conversions c join public.stripe_events s on s.id=c.stripe_event_id left join public.events e on e.id=c.event_id
 left join lateral(select sum(amount_cents) amount from public.refunds where stripe_payment_intent_id=s.stripe_payment_intent_id and status='succeeded')refunds on true
 where c.client_id=contact.client_id and c.deal_id is null and s.payment_status='paid'
 and not exists(select 1 from public.deal_payments dp join public.deals d on d.id=dp.deal_id where dp.stripe_event_id=s.id and d.client_id=contact.client_id)
 ) select coalesce(jsonb_agg(value),'[]') into payments from (select value from deal_rows union all select value from direct_rows) all_payments;
 end if;
 return jsonb_build_object('client_id',contact.client_id,'requests',requests,'payments',payments,'can_view_payments',contact.portal_role in ('client_admin','organizer'));
exception when no_data_found then raise exception 'Client portal access required' using errcode='42501'; when too_many_rows then raise exception 'Client portal account requires review' using errcode='42501';
end $function$;

CREATE OR REPLACE FUNCTION private.get_client_portal_proposals()
 RETURNS TABLE(id uuid, deal_id uuid, package_name text, price numeric, currency text, expires_on date, status text, subject text, body_text text, deposit_url text, created_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.deal_id, p.package_name, p.price, p.currency, p.expires_on,
         p.status, p.subject, p.body_text, p.deposit_url, p.created_at
  from public.client_contacts cc
  join public.deals d on d.client_id = cc.client_id
  join public.proposals p on p.deal_id = d.id
  where private.website_portal_identity_allowed() and cc.user_id = auth.uid()
    and cc.portal_role in ('client_admin','organizer')
    and p.status in ('sent','approved','decision_pending')
  order by p.created_at desc
$function$;

CREATE OR REPLACE FUNCTION private.resolve_booking_change_request(p_request_id uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  change_request public.booking_change_requests%rowtype;
  event_row public.events%rowtype;
  new_start timestamptz;
begin
  if not private.website_portal_identity_allowed() then
    raise exception 'Active client or staff sign-in required' using errcode='42501';
  end if;
  if p_decision not in ('approved', 'declined') then
    raise exception 'Decision must be approved or declined' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.users
    where id = (select auth.uid()) and role = 'admin' and active
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into change_request
  from public.booking_change_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Booking change request not found' using errcode = 'P0002';
  end if;
  if change_request.status <> 'pending' then
    raise exception 'Booking change request has already been resolved' using errcode = 'P0001';
  end if;

  select * into event_row
  from public.events
  where id = change_request.event_id
  for update;

  if not found then
    raise exception 'Event not found' using errcode = 'P0002';
  end if;

  if p_decision = 'approved' then
    if event_row.client_id is distinct from change_request.client_id then
      raise exception 'Event and request must belong to the same client' using errcode='42501';
    end if;
    if event_row.archived_at is not null or event_row.status in ('completed','cancelled') then
      raise exception 'Closed events cannot be changed' using errcode='22023';
    end if;
  end if;

  if p_decision = 'approved' and change_request.request_type = 'cancellation' then
    update public.events
    set status = 'cancelled'::public.event_status,
        updated_at = now()
    where id = event_row.id;
  elsif p_decision = 'approved' and change_request.request_type = 'reschedule' then
    if change_request.proposed_date is null or change_request.proposed_time is null then
      raise exception 'Reschedule request is missing its proposed date or time' using errcode = '22023';
    end if;
    if not exists (
      select 1 from pg_catalog.pg_timezone_names
      where name = coalesce(change_request.proposed_timezone, 'UTC')
    ) then
      raise exception 'Reschedule request has an invalid timezone' using errcode = '22023';
    end if;

    new_start := make_timestamptz(
      extract(year from change_request.proposed_date)::int,
      extract(month from change_request.proposed_date)::int,
      extract(day from change_request.proposed_date)::int,
      split_part(change_request.proposed_time, ':', 1)::int,
      split_part(change_request.proposed_time, ':', 2)::int,
      0,
      coalesce(change_request.proposed_timezone, 'UTC')
    );

    if new_start <= now() then raise exception 'Choose a future date and time' using errcode='22023';end if;

    update public.events
    set scheduled_start_time = new_start,
        updated_at = now()
    where id = event_row.id;
  end if;

  update public.booking_change_requests
  set status = p_decision,
      resolved_at = now(),
      resolved_by = (select auth.uid()),
      updated_at = now()
  where id = change_request.id;

  return jsonb_build_object(
    'request_id', change_request.id,
    'event_id', change_request.event_id,
    'status', p_decision,
    'request_type', change_request.request_type,
    'scheduled_start_time', case
      when p_decision = 'approved' and change_request.request_type = 'reschedule' then new_start
      else event_row.scheduled_start_time
    end,
    'event_status', case
      when p_decision = 'approved' and change_request.request_type = 'cancellation' then 'cancelled'
      else event_row.status::text
    end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_client_recommendation_templates(p_limit integer DEFAULT 100)
 RETURNS TABLE(id uuid, name text, description text, category text, game_type_id text, thumbnail_url text, estimated_time_minutes integer, is_published boolean, deleted_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.website_portal_identity_allowed() then
    raise exception 'Active client or staff sign-in required' using errcode='42501';
  end if;
  if not private.has_backoffice_role(array['admin'])
     and not exists (
       select 1 from public.client_contacts cc
       where cc.user_id = (select auth.uid())
     ) then
    raise exception using errcode = '42501', message = 'Client contact access required';
  end if;

  return query
  select gt.id, gt.name, gt.description, gt.category, gt.game_type_id,
         gt.thumbnail_url, gt.estimated_time_minutes, gt.is_published,
         gt.deleted_at, gt.created_at, gt.updated_at
  from public.game_templates gt
  where gt.is_published is true
    and gt.deleted_at is null
    and gt.game_type_id <> 'global_music'
  order by gt.updated_at desc nulls last
  limit least(greatest(coalesce(p_limit, 100), 1), 100);
end;
$function$;

CREATE OR REPLACE FUNCTION public.duplicate_client_event(p_source_event_id uuid, p_title text, p_scheduled_start_time timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_source public.events%rowtype;
  v_contact public.client_contacts%rowtype;
  v_new_event_id uuid;
  v_round record;
  v_new_round_id uuid;
begin
  if not private.website_portal_identity_allowed() then
    raise exception 'Active client or staff sign-in required' using errcode='42501';
  end if;
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if nullif(btrim(p_title), '') is null then
    raise exception 'A title is required' using errcode='22023';
  end if;
  if p_scheduled_start_time is null or p_scheduled_start_time <= now() then
    raise exception 'Choose a future event date' using errcode='22023';
  end if;

  select e.* into v_source from public.events e where e.id=p_source_event_id;
  if v_source.id is null then raise exception 'Source event not found' using errcode='P0002'; end if;
  select cc.* into v_contact
  from public.client_contacts cc
  where cc.client_id=v_source.client_id and cc.user_id=(select auth.uid())
    and cc.portal_role in ('client_admin','organizer')
  limit 1;
  if v_contact.id is null then
    raise exception 'Not authorized to duplicate this event' using errcode='42501';
  end if;

  insert into public.events(
    host_id,host_code,status,client_id,title,mode,team_formation_mode,event_type,
    escape_room_type,host_welcome_message,target_completion_time,
    scheduled_start_time,event_timezone,settings,contact_email,code,support_code,
    cohost_code,spectator_code,value,attendee_count,lifecycle_metadata
  ) values (
    null,private.generate_event_code(12),'draft',v_source.client_id,btrim(p_title),
    v_source.mode,v_source.team_formation_mode,v_source.event_type,
    v_source.escape_room_type,v_source.host_welcome_message,
    v_source.target_completion_time,p_scheduled_start_time,v_source.event_timezone,
    coalesce(v_source.settings,'{}'::jsonb),v_source.contact_email,
    private.generate_event_code(10),private.generate_event_code(12),
    private.generate_event_code(12),private.generate_event_code(10),
    v_source.value,v_source.attendee_count,
    jsonb_build_object('duplicated_from_event_id',v_source.id,
      'duplicated_by_contact_id',v_contact.id,'duplicated_at',now(),
      'staffing_reset',true,'runtime_reset',true)
  ) returning id into v_new_event_id;

  for v_round in
    select r.* from public.rounds r where r.event_id=v_source.id
    order by r."order",r.created_at,r.id
  loop
    insert into public.rounds(event_id,template_id,title,type,"order",content,settings,thumbnail_url)
    values(v_new_event_id,v_round.template_id,v_round.title,v_round.type,v_round."order",
      v_round.content,v_round.settings,v_round.thumbnail_url)
    returning id into v_new_round_id;
    insert into public.questions(event_id,round_id,options,order_index,prompt_text,
      correct_answers,media_url,game_metadata)
    select v_new_event_id,v_new_round_id,q.options,q.order_index,q.prompt_text,
      q.correct_answers,q.media_url,q.game_metadata
    from public.questions q where q.event_id=v_source.id and q.round_id=v_round.id;
  end loop;

  insert into public.questions(event_id,round_id,options,order_index,prompt_text,
    correct_answers,media_url,game_metadata)
  select v_new_event_id,null,q.options,q.order_index,q.prompt_text,
    q.correct_answers,q.media_url,q.game_metadata
  from public.questions q where q.event_id=v_source.id and q.round_id is null;

  insert into public.icebreaker_questions(event_id,question_text,order_index,is_active,
    show_on_broadcast,display_type,allow_multiple)
  select v_new_event_id,iq.question_text,iq.order_index,iq.is_active,
    iq.show_on_broadcast,iq.display_type,iq.allow_multiple
  from public.icebreaker_questions iq where iq.event_id=v_source.id;

  insert into public.round_states(event_id,phase,current_question_index,timer_running,game_state,updated_at)
  values(v_new_event_id,'lobby',0,false,'{}'::jsonb,now());
  return v_new_event_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_client_event_recap(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.events; result jsonb; live_result jsonb; standings jsonb;
 participants bigint; responders bigint; graded bigint; correct bigint; badges bigint;
 supported boolean;
begin
  if not private.website_portal_identity_allowed() then
    raise exception 'Active client or staff sign-in required' using errcode='42501';
  end if;
 if auth.uid() is null or not exists (
   select 1 from public.events ev join public.client_contacts c on c.client_id=ev.client_id
   where ev.id=p_event and c.user_id=auth.uid()
 ) then raise exception 'Client event access denied' using errcode='42501'; end if;
 select * into strict e from public.events where id=p_event;
 if e.status::text <> 'completed' then
   raise exception 'Completed event required' using errcode='55000';
 end if;
 -- Use the same durable completion reference as Admin closeout. Never rank mutable scores.
 select nullif(rs.game_state->'final_result','null'::jsonb),
   coalesce(nullif(r.final_result,'null'::jsonb),nullif(rs.game_state->'final_result','null'::jsonb))
 into live_result,result from public.events ev
 left join public.round_states rs on rs.event_id=ev.id
 left join private.event_completion_results l on l.event_id=ev.id
 left join private.trivia_completed_runs r on r.event_id=l.event_id and r.result_id=l.result_id
 where ev.id=p_event;
 select count(*) into participants from public.players where event_id=p_event;
 supported:=result->>'game_type'='trivia' and live_result->>'id'=result->>'id';
 if supported then
   select count(distinct s.player_id), count(*) filter(where s.is_correct is not null),
     count(*) filter(where s.is_correct is true)
   into responders,graded,correct from public.submissions s
   where s.event_id=p_event and s.answer_type='standard';
 end if;
 -- Frozen badge totals include orchestrator awards that are not player_badges rows.
 if jsonb_typeof(result#>'{badge_totals,rows}')='array' then
   select coalesce(sum((category.value #>> '{}')::bigint),0) into badges
   from jsonb_array_elements(result#>'{badge_totals,rows}') row
   cross join lateral jsonb_each(row) category
   where category.key in ('lightning','round_mvp','host_favorite','hot_streak','perfect_round','comeback','clutch_finish','photo_finish','team_spirit');
 end if;
 if jsonb_typeof(result->'standings')='array' then
   select coalesce(jsonb_agg(jsonb_build_object('rank',row->'rank','name',row->'name','score',row->'score')
     order by (row->>'rank')::integer,row->>'id'),'[]'::jsonb) into standings
   from jsonb_array_elements(result->'standings') row;
 end if;
 return jsonb_build_object('event_id',e.id,'title',e.title,'participant_count',participants,
   'participation_percentage',case when supported and e.mode='individual' and participants>0
     then round(100.0*responders/participants) end,
   'accuracy_percentage',case when supported and graded>0 then round(100.0*correct/graded) end,
   'badge_count',badges,'standings',standings,'result_id',result->'id');
end $function$;

CREATE OR REPLACE FUNCTION public.get_client_event_feedback_summaries(p_event_ids uuid[])
 RETURNS TABLE(event_id uuid, response_count bigint, average_rating numeric, recommend_percentage integer, favorite_breakdown jsonb, difficulty_breakdown jsonb, repeated_words jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.website_portal_identity_allowed() then
    raise exception 'Active client or staff sign-in required' using errcode='42501';
  end if;
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_event_ids IS NULL OR cardinality(p_event_ids) = 0 THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_event_ids) requested(event_id)
    LEFT JOIN public.events e ON e.id = requested.event_id
    LEFT JOIN public.client_contacts cc
      ON cc.client_id = e.client_id AND cc.user_id = (SELECT auth.uid())
    LEFT JOIN public.users u
      ON u.id = (SELECT auth.uid()) AND u.role = 'admin'
    WHERE cc.id IS NULL AND u.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Not authorized to view feedback for one or more events';
  END IF;

  RETURN QUERY
  WITH eligible AS (
    SELECT ef.*
    FROM public.event_feedback ef
    WHERE ef.event_id = ANY(p_event_ids)
  ),
  summary AS (
    SELECT
      ef.event_id,
      count(*) AS response_count,
      round(avg(ef.rating)::numeric, 1) AS average_rating,
      round(
        100.0 * count(*) FILTER (WHERE ef.would_recommend IS TRUE)
        / nullif(count(*) FILTER (WHERE ef.would_recommend IS NOT NULL), 0)
      )::integer AS recommend_percentage
    FROM eligible ef
    GROUP BY ef.event_id
    HAVING count(*) >= 3
  )
  SELECT
    s.event_id,
    s.response_count,
    s.average_rating,
    s.recommend_percentage,
    COALESCE((
      SELECT jsonb_object_agg(counted.label, counted.total ORDER BY counted.label)
      FROM (
        SELECT ef.answers->>'favorite' AS label, count(*) AS total
        FROM eligible ef
        WHERE ef.event_id = s.event_id AND nullif(btrim(ef.answers->>'favorite'), '') IS NOT NULL
        GROUP BY ef.answers->>'favorite'
      ) counted
    ), '{}'::jsonb),
    COALESCE((
      SELECT jsonb_object_agg(counted.label, counted.total ORDER BY counted.label)
      FROM (
        SELECT ef.answers->>'difficulty' AS label, count(*) AS total
        FROM eligible ef
        WHERE ef.event_id = s.event_id AND nullif(btrim(ef.answers->>'difficulty'), '') IS NOT NULL
        GROUP BY ef.answers->>'difficulty'
      ) counted
    ), '{}'::jsonb),
    COALESCE((
      SELECT jsonb_object_agg(counted.label, counted.total ORDER BY counted.total DESC, counted.label)
      FROM (
        SELECT lower(btrim(ef.answers->>'word')) AS label, count(*) AS total
        FROM eligible ef
        WHERE ef.event_id = s.event_id AND nullif(btrim(ef.answers->>'word'), '') IS NOT NULL
        GROUP BY lower(btrim(ef.answers->>'word'))
        HAVING count(*) >= 2
        ORDER BY total DESC, label
        LIMIT 10
      ) counted
    ), '{}'::jsonb)
  FROM summary s;
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_to_experience_proposal(p_proposal_id uuid, p_decision text, p_comment text DEFAULT NULL::text)
 RETURNS event_experience_proposals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_contact public.client_contacts;
  v_proposal public.event_experience_proposals;
begin
  if not private.website_portal_identity_allowed() then
    raise exception 'Active client or staff sign-in required' using errcode='42501';
  end if;
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'Invalid experience proposal decision';
  END IF;

  SELECT cc.* INTO v_contact
  FROM public.client_contacts cc
  JOIN public.events e ON e.client_id = cc.client_id
  JOIN public.event_experience_proposals ep ON ep.event_id = e.id
  WHERE ep.id = p_proposal_id
    AND cc.user_id = (SELECT auth.uid())
    AND cc.portal_role IN ('client_admin', 'organizer')
  LIMIT 1;

  IF v_contact.id IS NULL THEN
    RAISE EXCEPTION 'Not authorized to respond to this proposal';
  END IF;

  IF p_decision = 'changes_requested' AND nullif(btrim(p_comment), '') IS NULL THEN
    RAISE EXCEPTION 'Please describe the requested changes';
  END IF;

  UPDATE public.event_experience_proposals
  SET status = p_decision,
      client_response = nullif(btrim(p_comment), ''),
      responded_by = v_contact.id,
      responded_at = now(),
      updated_at = now()
  WHERE id = p_proposal_id
    AND status = 'pending'
  RETURNING * INTO v_proposal;

  IF v_proposal.id IS NULL THEN
    RAISE EXCEPTION 'This proposal is no longer awaiting a response';
  END IF;

  UPDATE public.events
  SET current_experience_proposal_id = v_proposal.id,
      experience_lineup_locked = (p_decision = 'approved'),
      updated_at = now()
  WHERE id = v_proposal.event_id;

  RETURN v_proposal;
END;
$function$;
