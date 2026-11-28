begin;
do $$declare u uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); other_client uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); other_event uuid:=gen_random_uuid(); contact uuid:=gen_random_uuid();begin
 insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at) values
 (u,'authenticated','authenticated','portal-attendee-'||u||'@example.invalid',now(),now(),now()),
 (outsider,'authenticated','authenticated','portal-outsider-'||outsider||'@example.invalid',now(),now(),now());
 update public.users set role='client' where id in (u,outsider);
 insert into public.clients(id,name) values(c,'EDDY QA rollback attendee owner'),(other_client,'EDDY QA rollback outsider');
 insert into public.client_contacts(id,client_id,user_id,name,email,portal_role) values(contact,c,u,'QA Organizer','portal-attendee-'||u||'@example.invalid','organizer'),(gen_random_uuid(),other_client,outsider,'QA Other','portal-outsider-'||outsider||'@example.invalid','organizer');
 insert into public.events(id,client_id,host_code,title,status,mode,event_type) values(e,c,'qa-'||e,'EDDY QA rollback attendee event','draft','individual','trivia'),(other_event,other_client,'qa-'||other_event,'EDDY QA rollback other event','draft','individual','trivia');
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);execute 'set local role authenticated';
 insert into public.event_attendees(event_id,client_id,created_by_contact_id,name,email) values(e,c,contact,'QA attendee','attendee@example.invalid');
 insert into public.event_attendees(event_id,client_id,created_by_contact_id,name,email) values(e,c,contact,'Duplicate name','attendee@example.invalid') on conflict(event_id,email) do nothing;
 if (select count(*) from public.event_attendees where event_id=e)<>1 then raise exception 'duplicate attendee not prevented';end if;
 begin
 insert into public.event_attendees(event_id,client_id,created_by_contact_id,name,email) values(other_event,other_client,contact,'Disallowed','wrong@example.invalid');
 raise exception 'cross-client attendee write allowed';
 exception when insufficient_privilege then null;end;
 begin
 insert into public.event_attendees(event_id,client_id,created_by_contact_id,name,email) values(e,other_client,contact,'Mismatched client','mismatch@example.invalid');
 raise exception 'mismatched event/client attendee write allowed';
 exception when insufficient_privilege or check_violation then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',outsider)::text,true);
 if (select count(*) from public.event_attendees where event_id=e)<>0 then raise exception 'outsider attendee read allowed';end if;
 execute 'reset role';update public.client_contacts set portal_role='viewer' where id=contact;
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);execute 'set local role authenticated';
 begin
 insert into public.event_attendees(event_id,client_id,created_by_contact_id,name,email) values(e,c,contact,'Viewer cannot edit','viewer@example.invalid');
 raise exception 'viewer attendee write allowed';
 exception when insufficient_privilege then null;end;
end $$;
rollback;
select 'PASS: ordinary client attendee save, duplicate prevention, foreign-client read/write denial, event/client mismatch denial and viewer edit denial; fixtures rolled back' result;
