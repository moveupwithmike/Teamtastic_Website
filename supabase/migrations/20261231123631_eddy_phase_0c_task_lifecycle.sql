-- Requires the Phase 0 reporting views. No backlog changes or cron invocations here.
set local lock_timeout = '3s';

-- An appointment time is not proof of attendance. Refuse missing, ambiguous,
-- archived, cancelled, already recorded and advanced deals, including direct RPCs.
create view public.eddy_pending_call_outcomes with (security_invoker=true) as
select b.*, d.id as outcome_deal_id
from public.eddy_sales_bookings b
join public.eddy_sales_deals d on d.primary_booking_id=b.id and d.prospect_id=b.prospect_id
where b.status='confirmed' and b.ends_at<=now()
  and b.cancelled_at is null and b.rescheduled_to_id is null
  and d.outcome='open' and d.stage='call_booked'
  and d.call_outcome is null and d.call_completed_at is null
  and not exists (select from public.deals other where other.primary_booking_id=b.id and other.id<>d.id);

revoke all on public.eddy_pending_call_outcomes from public,anon,authenticated,service_role;
grant select on public.eddy_pending_call_outcomes to service_role;

CREATE OR REPLACE FUNCTION automation.prepare_post_call_tasks()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare created_count integer;
begin
  insert into public.tasks(prospect_id,title,description,priority,due_at,source,fingerprint)
  select b.prospect_id,'Record call outcome for '||b.name,
    'Mark the call qualified, follow-up, unqualified, or no-show; capture package, budget, and next step.',
    'high',b.ends_at,'office_post_call','office:post-call:'||b.id::text
  from public.eddy_pending_call_outcomes b
  on conflict (fingerprint) where fingerprint is not null do nothing;
  get diagnostics created_count=row_count;
  return jsonb_build_object('created',created_count);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.apply_post_call_outcome(p_booking_id uuid, p_outcome text, p_package_name text DEFAULT NULL::text, p_budget_amount numeric DEFAULT NULL::numeric, p_next_step text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_actor text DEFAULT 'office'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  booking_record public.bookings%rowtype;
  deal_record public.deals%rowtype;
  target_stage text;
  clean_notes text := nullif(trim(p_notes), '');
begin
  if p_outcome is null or p_outcome not in ('qualified','unqualified','follow_up','no_show') then
    return jsonb_build_object('updated',false,'reason','invalid_outcome');
  end if;
  if p_budget_amount is not null and p_budget_amount < 0 then
    return jsonb_build_object('updated',false,'reason','invalid_budget');
  end if;

  select * into booking_record from public.bookings where id=p_booking_id for update;
  if booking_record.id is null then return jsonb_build_object('updated',false,'reason','booking_not_found'); end if;
  -- Lock the exact deal before the final eligibility check. A missing link
  -- requires review. Synchronizing here could recreate an archived opportunity.
  select d.* into deal_record from public.deals d
  where d.primary_booking_id=p_booking_id and d.prospect_id=booking_record.prospect_id
  for update;
  if not exists (select from public.eddy_pending_call_outcomes b
                 where b.id=p_booking_id and b.outcome_deal_id=deal_record.id) then
    return jsonb_build_object('updated',false,'reason','call_not_eligible');
  end if;

  if p_outcome='no_show' then
    update public.bookings set status='no_show',updated_at=now() where id=p_booking_id;
    target_stage := deal_record.stage;
  else
    update public.bookings set status='completed',updated_at=now() where id=p_booking_id;
    target_stage := case when p_outcome='qualified' then 'proposal_needed'
      when p_outcome='unqualified' then 'closed_lost' else 'call_completed' end;
  end if;

  update public.deals set
    stage=target_stage,
    outcome=case when p_outcome='unqualified' then 'lost' else public.deals.outcome end,
    lost_at=case when p_outcome='unqualified' then now() else public.deals.lost_at end,
    lost_reason=case when p_outcome='unqualified' then coalesce(clean_notes,'Not qualified after discovery call') else public.deals.lost_reason end,
    call_outcome=p_outcome,
    call_completed_at=now(),
    package_name=coalesce(nullif(trim(p_package_name),''),public.deals.package_name),
    budget_amount=coalesce(p_budget_amount,public.deals.budget_amount),
    expected_value=coalesce(p_budget_amount,public.deals.expected_value),
    call_notes=clean_notes,
    next_action=case when p_outcome='unqualified' then null
      when p_outcome='no_show' then 'Send no-show rebooking follow-up'
      when p_outcome='qualified' then coalesce(nullif(trim(p_next_step),''),'Prepare and send proposal')
      else coalesce(nullif(trim(p_next_step),''),'Complete the agreed follow-up') end,
    next_action_due_at=case when p_outcome='unqualified' then null else now()+interval '1 day' end,
    stage_source='post_call_outcome',stage_source_id=p_booking_id::text,
    metadata=public.deals.metadata || jsonb_build_object('last_outcome_actor',left(coalesce(p_actor,'office'),200)),
    updated_at=now()
  where id=deal_record.id returning * into deal_record;

  update public.tasks set status='completed',updated_at=now()
  where prospect_id=booking_record.prospect_id and source='native_booking' and fingerprint='booking:prep:'||p_booking_id::text and status in ('open','in_progress');
  update public.tasks set status='completed',updated_at=now()
  where prospect_id=booking_record.prospect_id and source='office_post_call' and fingerprint='office:post-call:'||p_booking_id::text and status in ('open','in_progress');

  insert into public.agent_log(agent_name,action,outcome,prospect_id,decision)
  values ('office','record_post_call_outcome','completed',deal_record.prospect_id,
    jsonb_build_object('deal_id',deal_record.id,'booking_id',p_booking_id,'call_outcome',p_outcome,'actor',p_actor));
  return jsonb_build_object('updated',true,'deal_id',deal_record.id,'stage',deal_record.stage,'outcome',deal_record.outcome);
end;
$function$
;

-- Recheck evidence at each pass. An automated receipt is not a human reply.
create view automation.eddy_holiday_inputs with (security_invoker=true) as
select l.id,l.prospect_id,l.created_at,
  greatest(l.preferred_event_date,l.alternate_event_date) as last_date,
  (extract(month from l.preferred_event_date)=12 and l.preferred_event_date>=current_date)
    or (extract(month from l.alternate_event_date)=12 and l.alternate_event_date>=current_date) as december,
  exists(select from public.messages m where m.prospect_id=l.prospect_id and m.direction='inbound'
    and coalesce(m.received_at,m.created_at)>=l.created_at) as replied,
  exists(select from public.messages m where m.prospect_id=l.prospect_id and m.direction='outbound'
    and m.message_type in ('manual','proposal') and m.sent_at>=l.created_at
    and m.status not in ('failed','bounced','cancelled')) as answered
from public.eddy_sales_leads l
join public.eddy_sales_prospects p on p.id=l.prospect_id
where l.lead_source in ('holiday_party_money_page','year_end_celebration_page','large_holiday_event_page')
  and l.unsubscribed is not true
  and p.status not in ('suppressed','not_interested','disqualified','converted')
  and not exists(select from public.suppression_list s where s.email_normalized in (l.email_normalized,p.email_normalized));

-- Only the latest form explicitly linked to the open early-stage deal is actionable.
create view automation.eddy_holiday_work with (security_invoker=true) as
select h.*, d.decision_date, coalesce(d.metadata->>'availability_confirmed','false')='true' as confirmed
from automation.eddy_holiday_inputs h
join public.eddy_sales_deals d on d.prospect_id=h.prospect_id
  and coalesce(d.metadata->>'latest_holiday_lead_id',d.metadata->>'lead_id')=h.id::text
where d.outcome='open' and d.stage in ('new_lead','qualified')
  and (h.last_date is null or h.last_date>=current_date)
  and (d.decision_date is null or d.decision_date>=current_date)
  and not exists(select from public.deals x where x.prospect_id=d.prospect_id and x.outcome='open' and x.id<>d.id);

revoke all on automation.eddy_holiday_inputs,automation.eddy_holiday_work from public,anon,authenticated,service_role;
grant select on automation.eddy_holiday_inputs,automation.eddy_holiday_work to service_role;

CREATE OR REPLACE FUNCTION automation.prepare_holiday_lead_sla()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_is_holiday boolean;
  h record;
  v_is_december boolean;
  v_deal_id uuid;
  v_description text;
  deadline date;
begin
  v_is_holiday := new.lead_source in (
    'holiday_party_money_page',
    'year_end_celebration_page',
    'large_holiday_event_page'
  );
  if v_is_holiday is not true or new.prospect_id is null then return new; end if;
  select * into h from automation.eddy_holiday_inputs where id=new.id and prospect_id=new.prospect_id;
  if not found or h.last_date<current_date or h.replied or h.answered then return new; end if;

  deadline:=case new.decision_timeline
    when 'this-week' then (new.created_at + interval '7 days')::date
    when '1-2-weeks' then (new.created_at + interval '14 days')::date
    when 'this-month' then (date_trunc('month',new.created_at)+interval '1 month - 1 day')::date end;
  if deadline<current_date then return new; end if;

  -- Serialize two new submissions without changing an already advanced opportunity.
  perform pg_advisory_xact_lock(hashtextextended(new.prospect_id::text,1));
  if exists (select from public.deals d where d.prospect_id=new.prospect_id
    and (d.outcome='previous_inquiry' or (d.outcome='open' and not exists (
      select from public.eddy_sales_deals s where s.id=d.id and s.stage in ('new_lead','qualified')
      and (s.decision_date is null or s.decision_date>=current_date)))))
    or (select count(*) from public.deals where prospect_id=new.prospect_id and outcome='open')>1
    or exists (select from public.deals d where d.prospect_id=new.prospect_id and d.outcome<>'open'
      and (d.metadata->>'lead_id'=new.id::text or d.metadata->>'latest_holiday_lead_id'=new.id::text))
    then return new; end if;
  v_is_december := h.december;
  v_description := concat_ws(E'\n',
    'Holiday lead response target: 15–30 minutes during business hours.',
    'Company: ' || coalesce(new.company, 'Not provided'),
    'Preferred date: ' || coalesce(new.preferred_event_date::text, 'Not provided'),
    'Alternate date: ' || coalesce(new.alternate_event_date::text, 'Not provided'),
    'Time zone: ' || coalesce(new.event_timezone, 'Not provided'),
    'Preferred time: ' || coalesce(new.preferred_time, 'Not provided'),
    'Team size: ' || coalesce(new.team_size, 'Not provided'),
    'Budget: ' || coalesce(new.budget_range, 'Not provided'),
    'Package: ' || coalesce(new.package_interest, 'Not provided'),
    'Decision timing: ' || coalesce(new.decision_timeline, 'Not provided')
  );

  select id into v_deal_id
  from public.deals
  where prospect_id = new.prospect_id and outcome = 'open'
  order by created_at desc limit 1 for update;

  if v_deal_id is not null and not exists (
    select from public.eddy_sales_deals d where d.id=v_deal_id and d.stage in ('new_lead','qualified')
      and d.outcome='open' and (d.decision_date is null or d.decision_date>=current_date)
      and not exists (select from public.leads newer where newer.prospect_id=new.prospect_id
        and newer.id::text=coalesce(d.metadata->>'latest_holiday_lead_id',d.metadata->>'lead_id')
        and newer.created_at>new.created_at)
  ) then return new; end if;
  if v_deal_id is null then
    insert into public.deals(
      prospect_id, title, stage, outcome, next_action, next_action_due_at,
      decision_date, stage_source, stage_source_id, source, metadata
    ) values (
      new.prospect_id,
      coalesce(nullif(new.company, ''), new.name) || ' — Holiday event',
      'new_lead', 'open', 'Respond and confirm holiday availability',
      new.created_at + interval '15 minutes',
      deadline,
      'holiday_lead', new.id::text, 'holiday_lead',
      jsonb_build_object(
        'lead_id', new.id,
        'preferred_event_date', new.preferred_event_date,
        'alternate_event_date', new.alternate_event_date,
        'event_timezone', new.event_timezone,
        'preferred_time', new.preferred_time,
        'budget_range', new.budget_range,
        'package_interest', new.package_interest,
        'decision_timeline', new.decision_timeline,
        'december_availability_risk', v_is_december
      )
    ) returning id into v_deal_id;
  else
    update public.deals set
      next_action = coalesce(public.deals.next_action, 'Respond and confirm holiday availability'),
      next_action_due_at = coalesce(public.deals.next_action_due_at, new.created_at + interval '15 minutes'),
      metadata = public.deals.metadata || jsonb_build_object(
        'latest_holiday_lead_id', new.id,
        'preferred_event_date', new.preferred_event_date,
        'event_timezone', new.event_timezone,
        'december_availability_risk', v_is_december
      ),
      updated_at = now()
    where id = v_deal_id;
  end if;

  select * into h from automation.eddy_holiday_work where id=new.id and prospect_id=new.prospect_id;
  if not found then return new; end if;
  insert into public.tasks(
    prospect_id, title, description, priority, due_at, source, fingerprint
  ) values (
    new.prospect_id,
    case when v_is_december then 'Holiday lead: confirm December availability' else 'Holiday lead: respond within 30 minutes' end,
    v_description,
    case when v_is_december or new.decision_timeline = 'this-week' then 'urgent' else 'high' end,
    new.created_at + interval '15 minutes',
    'holiday_sla',
    'holiday:speed-to-lead:' || new.id::text
  ) on conflict (fingerprint) where fingerprint is not null do nothing;

  if v_is_december and not h.confirmed then
    insert into public.tasks(
      prospect_id, title, description, priority, due_at, source, fingerprint
    ) values (
      new.prospect_id, 'Check prime-time December capacity',
      'The requested date falls in December. Confirm host and production capacity before promising availability.',
      'urgent', now(), 'holiday_sla', 'holiday:december-risk:' || new.id::text
    ) on conflict (fingerprint) where fingerprint is not null do nothing;
  end if;

  insert into public.tasks(prospect_id, title, description, priority, due_at, source, fingerprint)
  select new.prospect_id, followup.title,
    'Use only if the prospect has not replied. Review the lead timeline before contacting them.',
    followup.priority, new.created_at + followup.delay, 'holiday_sla',
    'holiday:followup:' || followup.day_number || ':' || new.id::text
  from (values
    (1, interval '1 day', 'Holiday lead follow-up — day 1', 'high'),
    (3, interval '3 days', 'Holiday lead follow-up — day 3', 'normal'),
    (7, interval '7 days', 'Holiday lead follow-up — day 7', 'normal')
  ) as followup(day_number, delay, title, priority)
  where (new.created_at + followup.delay)::date <= coalesce(least(h.last_date,h.decision_date),'infinity'::date)
    and new.created_at + followup.delay >= now()
  on conflict (fingerprint) where fingerprint is not null do nothing;

  return new;
end;
$function$
;

-- Match by exact fingerprint AND owner. Promote the original task in place
-- instead of leaving a warning, a breach and a response task open together.
create view automation.eddy_holiday_task_state with (security_invoker=true) as
select t.id,t.prospect_id,t.source,t.priority,t.fingerprint,t.due_at,
  h.created_at, k.kind,
  case
    when w.id is null then 'inactive'
    when k.kind='capacity' and (w.confirmed or w.december is not true) then 'closed_capacity'
    when k.kind='response' and h.answered then 'answered'
    when k.kind='followup' and h.replied then 'replied'
    when k.kind='followup' and t.due_at::date>least(h.last_date,w.decision_date) then 'after_deadline'
    when k.kind='followup' and exists (
      select from public.eddy_sales_tasks newer
      where newer.prospect_id=t.prospect_id and newer.source in ('holiday_sla','holiday_sla_escalation')
        and newer.fingerprint in ('holiday:followup:3:'||l.id,'holiday:followup:7:'||l.id)
        and newer.due_at>t.due_at and newer.due_at<=now()
    ) then 'superseded'
    else 'active' end as disposition
from public.eddy_sales_tasks t
join public.eddy_sales_leads l on l.prospect_id=t.prospect_id
cross join lateral (values
  ('response','holiday:speed-to-lead:'||l.id),
  ('capacity','holiday:december-risk:'||l.id),
  ('followup','holiday:followup:1:'||l.id),
  ('followup','holiday:followup:3:'||l.id),
  ('followup','holiday:followup:7:'||l.id)
) k(kind,fp)
left join automation.eddy_holiday_inputs h on h.id=l.id
left join automation.eddy_holiday_work w on w.id=l.id
where t.source in ('holiday_sla','holiday_sla_escalation') and t.status='open'
  and t.assigned_to='michael' and t.fingerprint=k.fp and t.client_id is null and t.event_id is null
  and l.lead_source in ('holiday_party_money_page','year_end_celebration_page','large_holiday_event_page');

revoke all on automation.eddy_holiday_task_state from public,anon,authenticated,service_role;
grant select on automation.eddy_holiday_task_state to service_role;

create function automation.eddy_close_expired_holiday_tasks()
returns integer language plpgsql set search_path='' as $$
declare closed integer;
begin
  update public.tasks t set status=case when s.disposition='answered' then 'completed' else 'cancelled' end,
    updated_at=now(),description=concat_ws(E'\n',t.description,'Closed by holiday review: '||s.disposition)
  from automation.eddy_holiday_task_state s
  where s.id=t.id and t.status='open' and t.assigned_to='michael' and t.source=s.source and t.prospect_id=s.prospect_id
    and t.fingerprint=s.fingerprint and s.disposition<>'active';
  get diagnostics closed=row_count;
  return closed;
end $$;
revoke execute on function automation.eddy_close_expired_holiday_tasks() from public,anon,authenticated;
grant execute on function automation.eddy_close_expired_holiday_tasks() to service_role;

create or replace function automation.refresh_holiday_sla_tasks()
returns jsonb language plpgsql set search_path='' as $$
declare closed integer; repaired integer;
begin
  closed:=automation.eddy_close_expired_holiday_tasks();

  update public.deals d set
    next_action=coalesce(nullif(trim(d.next_action),''),'Review opportunity and set the next sales action'),
    next_action_due_at=coalesce(d.next_action_due_at,now()), updated_at=now()
  from public.eddy_sales_deals s
  where d.id=s.id and d.outcome='open' and d.stage in ('new_lead','qualified','call_booked','proposal_needed','proposal_sent','decision_pending')
    and (d.decision_date is null or d.decision_date>=current_date)
    and (nullif(trim(d.next_action),'') is null or d.next_action_due_at is null);
  get diagnostics repaired=row_count;
  return jsonb_build_object('cancelled_followups',closed,'repaired_open_deals',repaired);
end $$;

create or replace function automation.escalate_holiday_sla()
returns jsonb language plpgsql set search_path='' as $$
declare v_15 integer; v_30 integer; v_deposit integer; v_december integer;
  v_followup integer; v_resolved integer; v_step integer; v_result jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('eddy.holiday.escalate',0));
  v_resolved:=automation.eddy_close_expired_holiday_tasks();
  with due as (
    select s.*,case
      when kind='response' and created_at<=now()-interval '30 minutes' then 'breach'
      when kind='response' and created_at<=now()-interval '15 minutes' then 'warning'
      when kind='capacity' and created_at<=now()-interval '30 minutes' then 'capacity'
      when kind='followup' then 'followup' end as level
    from automation.eddy_holiday_task_state s
    where s.disposition='active' and s.due_at<=now()
  ), promoted as (
    update public.tasks t set source='holiday_sla_escalation',updated_at=now(),
      priority=case when s.level in ('breach','capacity') or t.priority='urgent' then 'urgent' else 'high' end,
      title=case s.level when 'breach' then 'Holiday response SLA breached'
        when 'warning' then 'Holiday lead approaching response SLA'
        when 'capacity' then 'December availability still unconfirmed'
        else 'Overdue: '||t.title end
    from due s where t.id=s.id and t.status='open' and s.level is not null
      and t.assigned_to='michael' and t.prospect_id=s.prospect_id
      and t.fingerprint=s.fingerprint and (t.source='holiday_sla'
        or (s.level='breach' and t.source='holiday_sla_escalation' and t.title='Holiday lead approaching response SLA'))
    returning s.level
  )
  select count(*) filter(where level='warning'),count(*) filter(where level='breach'),
    count(*) filter(where level='capacity'),count(*) filter(where level='followup')
  into v_15,v_30,v_december,v_followup from promoted;

  -- A paid deposit is a service obligation even after a sale advances.
  insert into public.tasks(prospect_id,title,description,priority,due_at,source,fingerprint)
  select p.prospect_id,'Deposit paid — immediate response required',
    'Verify the payment and review the next service step.','urgent',now(),'holiday_sla_escalation','holiday:escalation:deposit:'||s.id
  from public.eddy_sales_payments p join public.deal_payments dp on dp.id=p.id
  join public.stripe_events s on s.id=dp.stripe_event_id
  join public.eddy_sales_leads l on l.id=p.lead_id and l.prospect_id=p.prospect_id
  where p.payment_kind='deposit' and s.product_key='hosted_event_deposit'
    and not exists(select from public.messages m where m.prospect_id=p.prospect_id and m.direction='outbound'
      and m.message_type in ('manual','proposal') and m.sent_at>=p.paid_at and m.status not in ('failed','bounced','cancelled'))
    and not exists(select from public.tasks t where t.source='phase4_paid_conversion'
      and t.prospect_id=p.prospect_id and t.status='completed' and t.updated_at>=p.paid_at)
  on conflict(fingerprint) where fingerprint is not null do nothing;
  get diagnostics v_deposit=row_count;
  update public.tasks t set status='completed',updated_at=now()
  from public.eddy_sales_payments p join public.deal_payments dp on dp.id=p.id
  where t.source='holiday_sla_escalation' and t.status='open' and t.prospect_id=p.prospect_id
    and t.fingerprint='holiday:escalation:deposit:'||dp.stripe_event_id
    and exists(select from public.eddy_sales_tasks s where s.id=t.id)
    and (exists(select from public.messages m where m.prospect_id=p.prospect_id and m.direction='outbound'
      and m.message_type in ('manual','proposal') and m.sent_at>=p.paid_at and m.status not in ('failed','bounced','cancelled'))
      or exists(select from public.tasks c where c.prospect_id=p.prospect_id and c.source='phase4_paid_conversion'
        and c.status='completed' and c.updated_at>=p.paid_at));
  get diagnostics v_step=row_count;
  v_resolved:=v_resolved+v_step;
  v_result:=jsonb_build_object('warnings_15m',v_15,'breaches_30m',v_30,'deposits_unhandled',v_deposit,'december_unresolved',v_december,'followups_overdue',v_followup,'resolved',v_resolved,'open_escalations',(select count(*) from public.eddy_sales_tasks where source='holiday_sla_escalation' and status in('open','in_progress')));
  insert into public.holiday_sla_escalation_runs(warnings_15m,breaches_30m,deposits_unhandled,december_unresolved,followups_overdue,resolved,result) values(v_15,v_30,v_deposit,v_december,v_followup,v_resolved,v_result);
  update public.daily_reports set summary=summary||jsonb_build_object('holiday_sla',v_result),updated_at=now() where report_date=current_date;
  return v_result;
end $$;


-- Do not allow a stale form to complete a task that has left the live queue.
create function public.eddy_complete_sla_task(p_id uuid)
returns jsonb language plpgsql set search_path='' as $$
declare person uuid;
begin
  update public.tasks t set status='completed',updated_at=now()
  from public.eddy_sales_tasks s
  where t.id=p_id and s.id=t.id and t.source='holiday_sla_escalation' and t.assigned_to='michael'
    and t.status in ('open','in_progress')
  returning t.prospect_id into person;
  return jsonb_build_object('updated',found,'prospect_id',person);
end $$;
revoke execute on function public.eddy_complete_sla_task(uuid) from public,anon,authenticated;
grant execute on function public.eddy_complete_sla_task(uuid) to service_role;
