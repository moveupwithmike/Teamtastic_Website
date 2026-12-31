\ir fixtures/eddy-rebooking.sql

\ir fixtures/eddy-sale.sql

do $$
declare
  candidate uuid; blocked uuid; buyer uuid; addr text; role_name text; deals_before integer; kind text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(role_name,'automation.process_rebooking_eligibilities(integer)','execute')
      or has_function_privilege(role_name,'automation.on_client_event_completed()','execute')
      or has_table_privilege(role_name,'automation.eddy_rebooking_review_queue','select')
      or has_table_privilege(role_name,'automation.eddy_rebooking_sources','select')<>(role_name='service_role')
      then raise exception 'Unexpected privileges for %',role_name; end if;
  end loop;
  foreach kind in array array['missing','previous','cancelled','ambiguous','testpayment','qa','mismatch'] loop
    perform pg_temp.sale(100,kind);
    if exists(select from rebooking_eligibilities) then raise exception 'Unsafe eligibility for %',kind; end if;
  end loop;
  if not exists(select from deals where stage='previous_inquiry' and outcome='previous_inquiry' and won_at is null)
    then raise exception 'Archive was promoted'; end if;

  perform pg_temp.sale(89);
  blocked:=pg_temp.sale(110);
  insert into suppression_list select contact_email from events where id=blocked;
  candidate:=pg_temp.sale(90);
  select prospect_id into strict buyer from deals where event_id=candidate;
  select email into strict addr from prospects where id=buyer;
  update events set status='completed' where id=candidate;
  select count(*) into deals_before from deals;
  if (select count(*) from rebooking_eligibilities)<>3 or not exists (
    select from rebooking_eligibilities where completed_event_id=candidate and eligible_at=now())
    then raise exception 'Wrong cooldown or duplicate'; end if;
  if automation.process_rebooking_eligibilities(0)<>0 then raise exception 'Zero limit ignored'; end if;
  if automation.process_rebooking_eligibilities(1)<>1 then raise exception 'Valid review blocked'; end if;
  if automation.process_rebooking_eligibilities()<>0 or
     (select count(*) from automation.eddy_rebooking_review_queue where completed_event_id=candidate)<>1
     then raise exception 'Retry or recipient mismatch'; end if;

  insert into leads(email_normalized,unsubscribed) values(addr,true);
  if exists(select from automation.eddy_rebooking_review_queue) then raise exception 'Unsubscribe ignored'; end if;
  update leads set unsubscribed=false;
  insert into bookings(prospect_id,status,starts_at) values(buyer,'confirmed',now()+interval '1 week');
  if exists(select from automation.eddy_rebooking_review_queue) then raise exception 'Booking ignored'; end if;
  update bookings set status='cancelled';
  insert into deals(id,prospect_id,outcome,stage) values(gen_random_uuid(),buyer,'open','new_lead');
  if exists(select from automation.eddy_rebooking_review_queue) then raise exception 'Open deal ignored'; end if;
  delete from deals where prospect_id=buyer and outcome='open';
  update deals set amount_refunded=1 where prospect_id=buyer;
  if exists(select from automation.eddy_rebooking_review_queue) then raise exception 'Refund ignored'; end if;
  update deals set amount_refunded=0 where prospect_id=buyer;
  if not exists(select from automation.eddy_rebooking_review_queue) then raise exception 'Fixture lost'; end if;
  begin
    insert into sequence_enrollments(sequence_id,prospect_id,status)
      select id,buyer,'active' from sequences;
    if exists(select from automation.eddy_rebooking_review_queue) then raise exception 'Enrollment ignored'; end if;
    raise exception 'rollback fixture' using errcode='PZ001';
  exception when sqlstate 'PZ001' then null; end;
  update client_contacts set email='changed@example.invalid' where email=addr;
  if exists(select from automation.eddy_rebooking_review_queue) then raise exception 'Changed recipient'; end if;
  if exists(select from rebooking_eligibilities where status<>'pending')
    or (select count(*) from deals)<>deals_before or exists(select from sequence_enrollments)
    or exists(select from messages) or exists(select from outreach_drafts) or exists(select from tasks)
    then raise exception 'Commercial side effect'; end if;
end $$;

\ir ../review/eddy-phase-0d-exclusions.sql
\ir ../review/eddy-phase-0d-hold.sql
do $$
declare
  e uuid; c uuid; due timestamptz; manifest jsonb; token uuid; n integer;
begin
  foreach due in array array['2027-02-13 23:24:58.669293+00'::timestamptz,
      '2027-02-19 20:20:01.224361+00','2027-02-27 00:00+00'] loop
    e:=gen_random_uuid(); c:=gen_random_uuid();
    insert into clients(id) values(c);
    insert into production_record_classification_status values('client',c,'unresolved',now());
    insert into events(id,status,client_id,title,completed_at) values(e,'completed',c,
      case when extract(day from due)=13 then 'Fixture' else 'Rehearsal' end,due-interval '2160 hours');
    insert into rebooking_eligibilities(client_id,completed_event_id,eligible_at,status)
      values(c,e,due,case when extract(day from due)=27 then 'cancelled' else 'pending' end);
  end loop;
  select jsonb_agg(to_jsonb(v) order by v.id) into manifest from eddy_exclusion_preview v;
  begin
    perform pg_temp.exclude_eddy_rehearsals(manifest-0);
    raise exception 'Partial batch accepted';
  exception when raise_exception then if sqlerrm<>'Reviewed pair missing or changed' then raise; end if; end;
  begin
    update events set title='Rehearsal edit' where title='Rehearsal';
    perform pg_temp.exclude_eddy_rehearsals(manifest);
    raise exception 'Stale batch accepted';
  exception when raise_exception then if sqlerrm<>'Reviewed pair missing or changed' then raise; end if; end;
  token:=pg_temp.exclude_eddy_rehearsals(manifest);
  begin
    update events set title='Rehearsal edit' where title='Rehearsal';
    perform pg_temp.undo_eddy_exclusions(token);
    raise exception 'Changed source restoration accepted';
  exception when raise_exception then if sqlerrm<>'Changed or missing exclusion batch' then raise; end if; end;
  if (select count(*) from rebooking_eligibilities where status='skipped')<>2
     or not exists(select from rebooking_eligibilities where status='cancelled' and completed_event_id=e)
    then raise exception 'Wrong exclusions'; end if;
  begin
    update rebooking_eligibilities set updated_at=now()+interval '1 day' where id=(manifest->0->>'id')::uuid;
    perform pg_temp.undo_eddy_exclusions(token);
    raise exception 'Stale restoration accepted';
  exception when raise_exception then if sqlerrm<>'Changed or missing exclusion batch' then raise; end if; end;
  if pg_temp.undo_eddy_exclusions(token)<>2 then raise exception 'Restore failed'; end if;
  if exists(select from automation.eddy_rebooking_exclusions where restored_at is null)
    or (select count(*) from eddy_exclusion_preview)<>2 then raise exception 'Journal mismatch'; end if;

  select count(*) into n from rebooking_eligibilities;
  begin
    grant execute on function automation.process_rebooking_eligibilities(integer) to authenticated;
    perform pg_temp.hold_eddy_rebooking();
    raise exception 'Unsafe rollback accepted';
  exception when raise_exception then if sqlerrm not like 'Unexpected rebooking definitions%' then raise; end if; end;
  perform pg_temp.hold_eddy_rebooking();
  perform pg_temp.sale(95);
  if automation.process_rebooking_eligibilities()<>0 or (select count(*) from rebooking_eligibilities)<>n
    or exists(select from sequence_enrollments) or exists(select from messages)
    or has_function_privilege('service_role','automation.process_rebooking_eligibilities(integer)','execute')
    then raise exception 'Recovery hold failed'; end if;
end $$;
rollback;
