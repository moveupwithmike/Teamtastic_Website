-- Website sales reporting only. All fixtures, snapshots and queued work roll back.
-- No feature switches are enabled and no email provider is called.
begin;
set local role service_role;
do $$
declare
  snapshot_day date := date '2099-04-01';
  token text := gen_random_uuid()::text;
  inquiry_id uuid;
  person_id uuid;
  fixture record;
  report jsonb;
  stored public.audience_snapshots%rowtype;
  first_snapshot uuid;
begin
  for fixture in select * from (values
    ('first-day', date '2099-01-02', true, false),
    ('last-day', date '2099-04-01', true, false),
    ('too-old', date '2099-01-01', true, false),
    ('future', date '2099-04-02', true, false),
    ('synthetic', date '2099-04-01', true, true),
    ('non-production', date '2099-04-01', false, false)
  ) f(label, created_day, production, synthetic)
  loop
    inquiry_id := gen_random_uuid();
    insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,occasion,created_at,context)
    values(inquiry_id,gen_random_uuid(),'Audience rollback QA',fixture.label||'-'||token||'@example.invalid',fixture.label||'-'||token||'@example.invalid',
      'event_quiz',fixture.label,fixture.created_day + time '12:00',jsonb_build_object('synthetic_test',fixture.synthetic));
    person_id := public.sync_inbound_lead(inquiry_id);
    if not exists(select 1 from public.deals where prospect_id=person_id) then
      insert into public.deals(prospect_id,title,source) values(person_id,'Audience rollback QA','test_qa');
    end if;
    insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence)
    values('lead',inquiry_id,case when fixture.production then 'production' else 'test_qa' end,'Rollback-only reporting regression','qa-owner','{}');
    if fixture.label='first-day' then
      update public.deals set stage='deposit_paid',outcome='won',won_at=fixture.created_day + time '12:00' where prospect_id=person_id;
    else
      update public.deals set outcome='lost',lost_reason='Too expensive',lost_at=fixture.created_day + time '12:00' where prospect_id=person_id;
    end if;
  end loop;
  report := public.prepare_audience_snapshot(snapshot_day);
  if report->>'prepared' is distinct from 'true' then raise exception 'Audience snapshot was not prepared'; end if;
  select * into stored from public.audience_snapshots where snapshot_date=snapshot_day;
  first_snapshot := stored.id;
  if (stored.summary->>'leads')::integer is distinct from 2 then raise exception 'Expected exactly two production enquiries in 90 days, got %',stored.summary; end if;
  if (stored.summary->>'progressed')::integer is distinct from 1 or (stored.summary->>'converted')::integer is distinct from 1 then raise exception 'Incorrect progress or conversion totals: %',stored.summary; end if;
  if (stored.summary->>'progression_rate')::numeric is distinct from 0.5 or (stored.summary->>'conversion_rate')::numeric is distinct from 0.5 then raise exception 'Incorrect report rates: %',stored.summary; end if;
  if stored.period_start is distinct from snapshot_day-89 or stored.period_end is distinct from snapshot_day then raise exception 'Report dates do not match 90-day calculation'; end if;
  if jsonb_array_length(stored.segments->'occasion')<>2 then raise exception 'Test or out-of-period segments leaked into the report'; end if;
  if jsonb_array_length(stored.objections)<>1 or (stored.objections->0->>'occurrences')::integer is distinct from 1 then raise exception 'Lost-sale themes include test or out-of-period records: %',stored.objections; end if;
  perform public.prepare_audience_snapshot(snapshot_day);
  if (select id from public.audience_snapshots where snapshot_date=snapshot_day) is distinct from first_snapshot then raise exception 'Refresh duplicated the snapshot'; end if;
  report := public.prepare_audience_snapshot(date '2098-01-01');
  if (report->'summary'->>'leads')::integer is distinct from 0 or report->'summary'->'conversion_rate' is distinct from 'null'::jsonb then raise exception 'Empty report invented a rate: %',report; end if;
  if has_function_privilege('anon','public.prepare_audience_snapshot(date)','execute') or has_function_privilege('authenticated','automation.prepare_audience_snapshot(date)','execute') then raise exception 'Audience report refresh is browser-accessible'; end if;
end $$;
rollback;
