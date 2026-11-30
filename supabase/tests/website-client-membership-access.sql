-- Requires the labelled existing QA organizer and existing staff identities. All fixtures, including draft/planning events and a session, roll back. No game or sender executes.
begin;set local qa.expect_hardened=true;
create temporary table website_access_results(test text,passed boolean);
grant insert on website_access_results to authenticated,anon,service_role;
do $test$
declare
 actor constant uuid:='d4bfd73d-7a6a-47d6-a450-0733844e5965';
 own_client constant uuid:='e774783d-1f4b-4205-a41a-2879faa63cfe';
 own_contact constant uuid:='612b8972-6e4f-4d15-8b71-459c91b9a389';
 foreign_client uuid:=gen_random_uuid(); foreign_contact uuid:=gen_random_uuid(); own_event uuid:=gen_random_uuid(); foreign_event uuid:=gen_random_uuid(); package_id uuid:=gen_random_uuid(); attendee_id uuid:=gen_random_uuid(); request_id uuid:=gen_random_uuid();
 admin_actor uuid; inactive_actor uuid; communication_id uuid:=gen_random_uuid(); proposal_id uuid:=gen_random_uuid(); scheduled_event uuid:=gen_random_uuid(); f record; visible_count integer; scenario text; status_value text; denied boolean; affected integer; outcome jsonb; hardened boolean:=current_setting('qa.expect_hardened')::boolean;
begin
 if not exists(select 1 from public.client_contacts cc join public.users u on u.id=cc.user_id where cc.id=own_contact and cc.client_id=own_client and cc.user_id=actor and cc.portal_role='organizer' and u.active) then raise exception 'Dedicated QA organizer changed; stop';end if;
 select id into admin_actor from public.users where role='admin' and active order by id limit 1;
 select id into inactive_actor from public.users where role='admin' and not active and not exists(select 1 from public.client_contacts cc where cc.user_id=users.id) order by id limit 1;
 if admin_actor is null or inactive_actor is null then raise exception 'Read-only staff identity fixtures missing';end if;
 insert into public.clients(id,name) values(foreign_client,'EDDY QA remaining access rollback client');
 insert into public.client_contacts(id,client_id,user_id,name,email,portal_role) values(foreign_contact,foreign_client,inactive_actor,'EDDY QA inactive membership','eddy-access-foreign@example.invalid','organizer');
 insert into public.events(id,client_id,host_code,status,title,draft_owner_id) values
 (own_event,own_client,'EDDY-ACCESS-'||own_event::text,'draft','EDDY QA remaining access own draft',actor),
 (foreign_event,foreign_client,'EDDY-ACCESS-'||foreign_event::text,'draft','EDDY QA remaining access foreign draft',actor);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','is_anonymous',false,'user_metadata',jsonb_build_object('role','admin'))::text,true);
 execute 'set local role authenticated';
 insert into public.booking_change_requests(id,event_id,client_id,requested_by_contact_id,request_type,reason) values(request_id,own_event,own_client,own_contact,'cancellation','EDDY QA pending access check');
 insert into website_access_results values('own pending booking-change request allowed',true);
 execute 'reset role'; delete from public.booking_change_requests where id=request_id; execute 'set local role authenticated';
 foreach status_value in array array['approved','declined'] loop
  denied:=false;
  begin
   insert into public.booking_change_requests(event_id,client_id,requested_by_contact_id,request_type,reason,status) values(own_event,own_client,own_contact,'cancellation','EDDY QA forged decision',status_value);
   raise sqlstate 'QA001';
  exception when sqlstate 'QA001' then null;when insufficient_privilege then denied:=true;end;
  if denied is distinct from hardened then raise exception 'Unexpected forged booking status result: %, %',status_value,denied;end if;
  insert into website_access_results values('booking-change forged '||status_value||case when hardened then ' blocked' else ' weakness reproduced' end,true);
 end loop;
 denied:=false;
 begin
  insert into public.booking_change_requests(event_id,client_id,requested_by_contact_id,request_type,reason,resolved_at,resolved_by) values(own_event,own_client,own_contact,'cancellation','EDDY QA forged resolution',now(),admin_actor);
  raise sqlstate 'QA001';
 exception when sqlstate 'QA001' then null;when insufficient_privilege then denied:=true;end;
 if denied is distinct from hardened then raise exception 'Unexpected forged resolution result';end if;
 insert into website_access_results values('booking-change forged resolver fields checked',true);
 denied:=false;
 begin insert into public.booking_change_requests(event_id,client_id,requested_by_contact_id,request_type,reason) values(foreign_event,own_client,own_contact,'cancellation','EDDY QA foreign event');exception when insufficient_privilege or invalid_parameter_value then denied:=true;end;
 if not denied then raise exception 'Foreign event request accepted';end if;
 insert into website_access_results values('foreign event booking change blocked',true);
 insert into public.client_saved_event_packages(id,client_id,created_by_contact_id,name,source_event_id) values(package_id,own_client,own_contact,'EDDY QA access package',own_event);
 update public.client_saved_event_packages set name='EDDY QA renamed package' where id=package_id;
 get diagnostics affected=row_count;if affected<>1 then raise exception 'Own package update failed';end if;
 insert into website_access_results values('own package create and edit allowed',true);
 denied:=false;
 begin update public.client_saved_event_packages set created_by_contact_id=foreign_contact where id=package_id;raise sqlstate 'QA001';exception when sqlstate 'QA001' then null;when insufficient_privilege then denied:=true;end;
 if denied is distinct from hardened then raise exception 'Unexpected package attribution result';end if;
 insert into website_access_results values('package creator attribution checked',true);
 denied:=false;
 begin update public.client_saved_event_packages set source_event_id=foreign_event where id=package_id;raise sqlstate 'QA001';exception when sqlstate 'QA001' then null;when insufficient_privilege then denied:=true;end;
 if denied is distinct from hardened then raise exception 'Unexpected package foreign source result';end if;
 insert into website_access_results values('package foreign event reference checked',true);
 insert into public.event_attendees(id,event_id,client_id,created_by_contact_id,name,email) values(attendee_id,own_event,own_client,own_contact,'EDDY QA access attendee','eddy-access@example.invalid');
 update public.event_attendees set department='QA' where id=attendee_id;
 get diagnostics affected=row_count;if affected<>1 then raise exception 'Own attendee update failed';end if;
 insert into website_access_results values('own attendee create and edit allowed',true);
 denied:=false;
 begin update public.event_attendees set created_by_contact_id=foreign_contact where id=attendee_id;raise sqlstate 'QA001';exception when sqlstate 'QA001' then null;when insufficient_privilege then denied:=true;end;
 if denied is distinct from hardened then raise exception 'Unexpected attendee attribution result';end if;
 insert into website_access_results values('attendee creator attribution checked',true);
 denied:=false;
 begin update public.event_attendees set event_id=foreign_event where id=attendee_id;raise sqlstate 'QA001';exception when sqlstate 'QA001' then null;when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Foreign event reassignment accepted';end if;
 insert into website_access_results values('attendee foreign event reassignment blocked',true);
 outcome:=public.get_client_portal_summary();
 if outcome->>'client_id' is distinct from own_client::text then raise exception 'Own portal summary unavailable';end if;
 insert into website_access_results values('own delegated portal summary allowed',true);
 denied:=false;
 begin perform public.get_client_event_recap(own_event);exception when object_not_in_prerequisite_state then denied:=true;end;
 if not denied then raise exception 'Authorized draft recap did not reach completed-event validation';end if;
 insert into website_access_results values('own recap reaches completed-event validation without running game',true);
 perform public.get_client_event_feedback_summaries(array[own_event]);
 insert into website_access_results values('own feedback summary read allowed',true);
 execute 'reset role';
 insert into public.event_requests(client_id,title) values(own_client,'EDDY QA remaining access request read');
 insert into public.booking_change_requests(event_id,client_id,requested_by_contact_id,request_type,reason,status) values(own_event,own_client,own_contact,'cancellation','EDDY QA read fixture','declined');
 insert into public.event_experience_proposals(id,event_id,version) values(proposal_id,own_event,1);
 insert into public.events(id,client_id,host_code,status,title,draft_owner_id,scheduled_start_time,code) values(scheduled_event,own_client,'EDDY-ACCESS-'||scheduled_event::text,'scheduled','EDDY QA remaining access prepared planning',actor,'2030-12-17 19:30+00','EDDY-QA-'||scheduled_event::text);
 execute 'set local role authenticated';
 insert into public.event_attendees(event_id,client_id,created_by_contact_id,name,email) values(scheduled_event,own_client,own_contact,'EDDY QA scheduled recipient','eddy-access@example.invalid');
 insert into public.event_communications(id,event_id,client_id,created_by_contact_id,communication_type,subject,message,recipients,scheduled_for,status) values(communication_id,scheduled_event,own_client,own_contact,'invitation','EDDY QA never-sent access fixture','Rollback only',array['eddy-access@example.invalid'],now()+interval '2 days','scheduled');
 insert into website_access_results values('prepared client invitation scheduling allowed; no dispatch',true);
 update public.event_communications set status='cancelled' where id=communication_id;
 get diagnostics affected=row_count;if affected<>1 then raise exception 'Own scheduled invitation cancellation failed';end if;
 insert into website_access_results values('client may cancel unchanged scheduled invitation',true);
 update public.client_contacts set phone='QA rollback phone' where id=own_contact;
 get diagnostics affected=row_count;if affected<>1 then raise exception 'Own contact edit failed';end if;
 insert into website_access_results values('normal own contact edit allowed',true);
 denied:=false;
 begin update public.client_contacts set portal_role='client_admin' where id=own_contact;exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Client self-promotion allowed';end if;
 insert into website_access_results values('client contact self-promotion blocked',true);
 execute 'reset role';
 update public.client_contacts set portal_role='client_admin' where id=own_contact;
 execute 'set local role authenticated';
 update public.clients set branding_config=jsonb_build_object('company_name','EDDY QA rollback branding') where id=own_client;
 get diagnostics affected=row_count;if affected<>1 then raise exception 'Client admin branding edit failed';end if;
 insert into website_access_results values('client admin branding edit allowed',true);
 denied:=false;
 begin update public.clients set lifetime_value=lifetime_value+1 where id=own_client;exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Client may change server-owned commercial value';end if;
 insert into website_access_results values('client server-owned commercial field update blocked',true);
 execute 'reset role';
 update public.client_contacts set portal_role='viewer' where id=own_contact;
 execute 'set local role authenticated';
 if not exists(select 1 from public.client_saved_event_packages where id=package_id) then raise exception 'Viewer lost own package read';end if;
 insert into website_access_results values('viewer retains own package read',true);
 update public.client_saved_event_packages set name='EDDY QA forbidden viewer edit' where id=package_id;
 get diagnostics affected=row_count;if affected<>0 then raise exception 'Viewer package edit allowed';end if;
 insert into website_access_results values('viewer package update affects zero rows',true);
 delete from public.event_attendees where id=attendee_id;
 get diagnostics affected=row_count;if affected<>0 then raise exception 'Viewer attendee deletion allowed';end if;
 insert into website_access_results values('viewer attendee deletion affects zero rows',true);
 denied:=false;
 begin insert into public.client_saved_event_packages(client_id,created_by_contact_id,name) values(own_client,own_contact,'EDDY QA forbidden viewer insert');exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Viewer package insert allowed';end if;
 insert into website_access_results values('viewer package insert blocked',true);
 execute 'reset role';
 update public.client_contacts set portal_role='organizer' where id=own_contact;
 foreach scenario in array array['anonymous_client','inactive_membership','revoked_session'] loop
  perform set_config('request.jwt.claim.sub',case when scenario='inactive_membership' then inactive_actor::text else actor::text end,true);
  outcome:=jsonb_build_object('sub',case when scenario='inactive_membership' then inactive_actor else actor end,'role','authenticated','is_anonymous',scenario='anonymous_client','user_metadata',jsonb_build_object('role','admin','active',true));
  if scenario='revoked_session' then outcome:=outcome||jsonb_build_object('session_id',gen_random_uuid());end if;
  perform set_config('request.jwt.claims',outcome::text,true);
  execute 'set local role authenticated';
  select count(*) into affected from public.clients where id=case when scenario='inactive_membership' then foreign_client else own_client end;
  if (affected=0) is distinct from hardened then raise exception 'Unexpected client row boundary %, %',scenario,affected;end if;
  insert into website_access_results values(scenario||' direct client row boundary checked',true);
  for f in select * from (values
   ('client_contacts','id',own_contact),('events','id',own_event),('event_requests','client_id',own_client),('booking_change_requests','event_id',own_event),('client_saved_event_packages','id',package_id),('event_attendees','id',attendee_id),('event_experience_proposals','id',proposal_id),('event_communications','id',communication_id)
  ) x(table_name,key_name,key_id) loop
   execute format('select count(*) from public.%I where %I=$1',f.table_name,f.key_name) into visible_count using f.key_id;
   if scenario='inactive_membership' and f.table_name='events' then
    if visible_count<>1 then raise exception 'Shared inactive-admin event boundary changed; refresh exclusion';end if;
    insert into website_access_results values('KNOWN EXCLUSION: shared game event admin policy still permits inactive-admin read',true);
   else
    if visible_count<>0 then raise exception 'Unauthorized table read: %, %',scenario,f.table_name;end if;
    insert into website_access_results values(scenario||' blocked from '||f.table_name,true);
   end if;
  end loop;
  for f in select * from (values
   ('claim','select * from public.claim_client_portal_contact()'),
   ('summary','select public.get_client_portal_summary()'),
   ('recommendations','select * from public.list_client_recommendation_templates(1)'),
   ('duplicate','select public.duplicate_client_event(null,''EDDY QA guard only'',now()+interval ''2 days'')'),
   ('recap','select public.get_client_event_recap(null)'),
   ('feedback','select * from public.get_client_event_feedback_summaries(array[null::uuid])'),
   ('proposal decision','select public.respond_to_experience_proposal(null,''approved'',null)'),
   ('booking resolver','select public.resolve_booking_change_request(null,''declined'')')
  ) x(name,sql) loop
   denied:=false;
   begin execute f.sql;exception when insufficient_privilege then denied:=true;end;
   if not denied then raise exception 'Unauthorized delegate call: %, %',scenario,f.name;end if;
   insert into website_access_results values(scenario||' blocked by '||f.name||' delegate',true);
  end loop;
  select count(*) into affected from public.get_client_portal_proposals();
  if affected<>0 then raise exception 'Unauthorized proposals visible';end if;
  insert into website_access_results values(scenario||' proposals delegate returns no rows',true);
  if scenario<>'revoked_session' then
   denied:=false;
   begin perform public.get_client_portal_summary();exception when insufficient_privilege then denied:=true;end;
   if denied is distinct from hardened then raise exception 'Unexpected delegated summary boundary %',scenario;end if;
   insert into website_access_results values(scenario||' delegated summary boundary checked',true);
  end if;
  execute 'reset role';
 end loop;
 perform set_config('request.jwt.claim.sub',admin_actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_actor,'role','authenticated','is_anonymous',false)::text,true);
 execute 'set local role authenticated';
 insert into public.booking_change_requests(id,event_id,client_id,requested_by_contact_id,request_type,reason) values(request_id,own_event,own_client,own_contact,'cancellation','EDDY QA administrator decline check');
 outcome:=public.resolve_booking_change_request(request_id,'declined');
 if outcome->>'status' is distinct from 'declined' then raise exception 'Active administrator could not decline request';end if;
 insert into website_access_results values('active administrator can decline without changing event',true);
 execute 'reset role';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_actor,'role','authenticated','is_anonymous',true)::text,true);
 execute 'set local role authenticated';
 denied:=false;
 begin perform public.resolve_booking_change_request(null,'declined');exception when insufficient_privilege then denied:=true;when no_data_found then null;end;
 if denied is distinct from hardened then raise exception 'Unexpected anonymous-admin resolver guard';end if;
 insert into website_access_results values('anonymous administrator booking resolver boundary checked',true);
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','is_anonymous',false)::text,true);
 execute 'set local role authenticated';
 perform public.claim_client_portal_contact();
 insert into website_access_results values('verified ordinary client retains already-claimed portal lookup',true);
 perform public.list_client_recommendation_templates(1);
 insert into website_access_results values('ordinary client retains published recommendation read',true);
 delete from public.client_saved_event_packages where id=package_id;
 get diagnostics affected=row_count;if affected<>1 then raise exception 'Organizer own package deletion failed';end if;
 insert into website_access_results values('organizer own package deletion allowed',true);
 delete from public.event_attendees where id=attendee_id;
 get diagnostics affected=row_count;if affected<>1 then raise exception 'Organizer own attendee deletion failed';end if;
 insert into website_access_results values('organizer own attendee deletion allowed',true);
 execute 'reset role';
end $test$;


create temporary table website_staff_policy_source as select tablename,policyname,qual,with_check from pg_policies where schemaname='public' and tablename in ('clients','client_contacts','client_saved_event_packages','booking_change_requests','event_attendees','event_requests','event_feedback','event_experience_proposals','event_communications') and (policyname like 'Admins %' or policyname='Allow admin manage clients');
grant select on website_staff_policy_source to authenticated;
do $staff$
declare actor uuid; active_admin uuid; inactive_admin uuid; scenario text; f record; allowed boolean; actual boolean; session_fixture uuid:=gen_random_uuid();
begin
 if (select count(*) from website_staff_policy_source)<>9 then raise exception 'Staff policy coverage changed';end if;
 select id into active_admin from public.users where role='admin' and active order by id limit 1;
 select id into inactive_admin from public.users where role='admin' and not active order by id limit 1;
 foreach scenario in array array['active_admin','inactive_admin','anonymous_admin','revoked_admin_session','ordinary_client_spoofed_metadata'] loop
  actor:=case when scenario='inactive_admin' then inactive_admin when scenario='ordinary_client_spoofed_metadata' then 'd4bfd73d-7a6a-47d6-a450-0733844e5965'::uuid else active_admin end;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',(jsonb_build_object('sub',actor,'role','authenticated','is_anonymous',scenario='anonymous_admin','user_metadata',jsonb_build_object('role','admin','active',true))||case when scenario='revoked_admin_session' then jsonb_build_object('session_id',gen_random_uuid()) else '{}'::jsonb end)::text,true);
  execute 'set local role authenticated';
  allowed:=scenario='active_admin';
  for f in select * from website_staff_policy_source loop
   execute 'select '||f.qual into actual;
   if actual is distinct from allowed then raise exception 'Unexpected staff USING %, %',f.policyname,scenario;end if;
   if f.with_check is not null then
    execute 'select '||f.with_check into actual;
    if actual is distinct from allowed then raise exception 'Unexpected staff WITH CHECK %, %',f.policyname,scenario;end if;
   end if;
   insert into website_access_results values(scenario||': '||f.tablename||' staff policy',true);
  end loop;
  execute 'reset role';
 end loop;
 insert into auth.sessions(id,user_id,created_at,updated_at,not_after) values(session_fixture,'d4bfd73d-7a6a-47d6-a450-0733844e5965',now(),now(),now()+interval '1 hour');
 perform set_config('request.jwt.claim.sub','d4bfd73d-7a6a-47d6-a450-0733844e5965',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub','d4bfd73d-7a6a-47d6-a450-0733844e5965','role','authenticated','is_anonymous',false,'session_id',session_fixture)::text,true);
 execute 'set local role authenticated';
 if not private.website_portal_identity_allowed() then raise exception 'Valid session fixture denied';end if;
 insert into website_access_results values('valid session identity accepted',true);
 execute 'reset role';
 update auth.sessions set not_after=now()-interval '1 second' where id=session_fixture;
 execute 'set local role authenticated';
 if private.website_portal_identity_allowed() then raise exception 'Expired session fixture allowed';end if;
 insert into website_access_results values('expired session identity denied',true);
 execute 'reset role';
end $staff$;

select * from website_access_results order by test;
rollback;
