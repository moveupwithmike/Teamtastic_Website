-- Pre-0D shared function bodies for drift checks in an isolated test transaction only.
CREATE OR REPLACE FUNCTION automation.on_client_event_completed()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_deal_id uuid;
  v_contact_id uuid;
begin
  if new.status::text = 'completed'
     and (tg_op = 'INSERT' or old.status::text is distinct from 'completed') then
    select d.id into v_deal_id from public.deals d
    where d.event_id = new.id order by d.updated_at desc limit 1;

    if v_deal_id is not null then
      update public.deals d
      set stage = 'completed', outcome = 'won', won_at = coalesce(d.won_at, now()),
          stage_source = 'event_completed', stage_source_id = new.id::text,
          next_action = 'Review rebooking eligibility after the cooling-off period',
          next_action_due_at = now() + interval '90 days', updated_at = now()
      where d.id = v_deal_id and automation.deal_stage_rank(d.stage) < 100;
    end if;

    select cc.id into v_contact_id from public.client_contacts cc
    where cc.client_id = new.client_id and cc.portal_role = 'client_admin'
    order by cc.created_at limit 1;

    if new.client_id is not null then
      insert into public.rebooking_eligibilities(
        client_id, client_contact_id, completed_event_id, completed_deal_id, eligible_at
      ) values (new.client_id, v_contact_id, new.id, v_deal_id, now() + interval '90 days')
      on conflict (completed_event_id) do nothing;
    end if;
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION automation.process_rebooking_eligibilities(p_limit integer DEFAULT 25)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_sequence_id uuid;
  v_row public.rebooking_eligibilities%rowtype;
  v_prospect_id uuid;
  v_deal_id uuid;
  v_processed integer := 0;
begin
  select s.id into v_sequence_id
  from public.sequences s
  where s.name = 'Client rebooking — 90 day' and s.status = 'active'
  order by s.created_at limit 1;
  if v_sequence_id is null then return 0; end if;

  for v_row in
    select r.* from public.rebooking_eligibilities r
    where r.status = 'pending' and r.eligible_at <= now()
    order by r.eligible_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  loop
    if exists (
      select 1 from public.events e
      where e.client_id = v_row.client_id
        and e.id <> v_row.completed_event_id
        and e.status::text not in ('completed','cancelled')
        and coalesce(e.scheduled_start_time, e.created_at) > now()
    ) then
      update public.rebooking_eligibilities set status='skipped',
        skip_reason='future_event_exists', updated_at=now() where id=v_row.id;
      continue;
    end if;
    if exists (
      select 1 from public.deals d where d.client_id=v_row.client_id and d.outcome='open'
    ) then
      update public.rebooking_eligibilities set status='skipped',
        skip_reason='open_deal_exists', updated_at=now() where id=v_row.id;
      continue;
    end if;
    if exists (
      select 1 from public.client_contacts cc
      join public.suppression_list sl on sl.email_normalized=lower(trim(cc.email))
      where cc.id=v_row.client_contact_id
    ) then
      update public.rebooking_eligibilities set status='skipped',
        skip_reason='contact_suppressed', updated_at=now() where id=v_row.id;
      continue;
    end if;

    select c.primary_prospect_id into v_prospect_id
    from public.clients c where c.id=v_row.client_id;
    if v_prospect_id is null then
      update public.rebooking_eligibilities set status='skipped',
        skip_reason='missing_prospect_link', updated_at=now() where id=v_row.id;
      continue;
    end if;

    insert into public.deals(
      prospect_id, client_id, title, stage, outcome, next_action,
      next_action_due_at, stage_source, stage_source_id, source, metadata
    ) values (
      v_prospect_id, v_row.client_id, 'Rebooking opportunity', 'rebooking', 'open',
      'Review and approve rebooking outreach', now(), 'event_completion',
      v_row.completed_event_id::text, 'client_rebooking',
      jsonb_build_object('completed_event_id',v_row.completed_event_id,'eligibility_id',v_row.id)
    ) returning id into v_deal_id;

    insert into public.sequence_enrollments(
      sequence_id, prospect_id, status, current_step, next_action_at
    ) values (v_sequence_id, v_prospect_id, 'pending', 0, now())
    on conflict do nothing;

    update public.rebooking_eligibilities
    set status='enrolled', updated_at=now() where id=v_row.id;
    v_processed := v_processed + 1;
  end loop;
  return v_processed;
end;
$function$;
