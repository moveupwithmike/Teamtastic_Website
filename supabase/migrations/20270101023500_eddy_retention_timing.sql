-- Phase 2C. Internal planning evidence only. No backfill, writes or scheduling.
set local lock_timeout='3s';

-- Earlier deliveries no longer qualify as the latest rebooking source. Bind
-- each one to its original Phase 0D revision and recheck the live receipt.
-- Only the separate current-event gate below can admit a review.
create view automation.eddy_retention_timing_sources with (security_invoker=true) as
with payments as materialized (
  select * from public.eddy_sales_payments
), forms as materialized (
  select id,prospect_id,submission_id,created_at,lead_source,audience_type,
         lower(btrim(occasion)) occasion,team_size
  from public.eddy_sales_leads
), history as (
  select r.id,r.client_id,r.client_contact_id,d.prospect_id,e.completed_at,e.started_at,
    e.scheduled_start_time,e.event_timezone,d.won_at,
    coalesce(receipt.lead_id::text,d.metadata->>'lead_id',d.metadata->>'latest_holiday_lead_id') lead_key,
    receipt.submission_id,
    d.metadata->>'lead_id' original_key,d.metadata->>'latest_holiday_lead_id' holiday_key,
    exists(select from payments x where x.deal_id=d.id and
      ((x.lead_id is not null and x.lead_id is distinct from receipt.lead_id) or
       (x.submission_id is not null and x.submission_id is distinct from receipt.submission_id))) conflicting_receipts
  from public.rebooking_eligibilities r
  join public.events e on e.id=r.completed_event_id and e.client_id=r.client_id
  join public.eddy_sales_deals d on d.id=r.completed_deal_id and d.client_id=r.client_id and d.event_id=e.id
  join public.eddy_sales_prospects p on p.id=d.prospect_id
  join public.clients c on c.id=r.client_id and c.primary_prospect_id=p.id and c.status='active'
  join public.eddy_sales_records cr on cr.record_type='client' and cr.record_id=c.id
  join public.client_contacts cc on cc.id=r.client_contact_id and cc.client_id=c.id
    and cc.portal_role='client_admin' and lower(btrim(cc.email))=p.email_normalized
  join lateral (
    select * from payments x where x.deal_id=d.id and x.prospect_id=p.id
    order by x.paid_at,x.id limit 1
  ) receipt on true
  where r.status='pending' and r.eligible_at=e.completed_at+interval '2160 hours'
    and r.eddy_review_revision=md5(jsonb_build_array(e.id,extract(epoch from e.completed_at),c.id,d.id,
      extract(epoch from d.won_at),p.id,cc.id,p.email_normalized,receipt.id,receipt.amount,extract(epoch from receipt.paid_at))::text)
    and e.status::text='completed' and e.completed_at between cr.since and now()
    and e.archived_at is null and e.cancelled_at is null and e.no_show_at is null
    and (e.lifecycle_metadata->>'synthetic_test') is distinct from 'true'
    and (e.settings->>'synthetic_test') is distinct from 'true'
    and (d.metadata->>'synthetic_test') is distinct from 'true'
    and (c.metadata->>'synthetic_test') is distinct from 'true'
    and (p.metadata->>'synthetic_test') is distinct from 'true'
    and (nullif(btrim(e.contact_email),'') is null or lower(btrim(e.contact_email))=p.email_normalized)
    and d.outcome='won' and d.stage in ('completed','event_scheduled','deposit_paid')
    and d.won_at<=e.completed_at and d.lost_at is null and d.cancelled_at is null and d.no_show is false
    and d.refund_status='none' and d.amount_refunded=0
    and not exists(select from public.deals x where x.event_id=e.id and x.id<>d.id)
)
select h.id,h.client_id,h.client_contact_id,h.prospect_id,h.completed_at,
  h.started_at,h.scheduled_start_time,
  case when length(h.event_timezone)<=64 and h.event_timezone ~ '^(UTC|[A-Za-z_]+/[A-Za-z0-9_+/-]+)$'
    then h.event_timezone end event_timezone,f.created_at requested,
  case when h.conflicting_receipts or coalesce(h.started_at,h.scheduled_start_time)>h.completed_at
    or (h.lead_key is not null or h.submission_id is not null) and (
      f.matches is distinct from 1 or f.created_at is null or f.created_at>h.won_at
      or f.created_at>coalesce(h.started_at,h.scheduled_start_time,h.completed_at)
      or (h.original_key is not null and h.original_key<>h.lead_key)
      or (h.holiday_key is not null and h.holiday_key<>h.lead_key)
      or (f.lead_source in ('holiday_party_money_page','year_end_celebration_page','large_holiday_event_page')
          and (f.audience_type is distinct from 'corporate' or coalesce(nullif(f.occasion,''),'holiday')<>'holiday'))
      or (h.holiday_key is not null and coalesce(f.lead_source,'') not in
        ('holiday_party_money_page','year_end_celebration_page','large_holiday_event_page')))
    then 'conflict'
    when f.audience_type='family' and f.occasion in ('reunion','family reunion') then 'reunion'
    when f.audience_type='corporate' and (f.occasion='holiday' or f.lead_source in
      ('holiday_party_money_page','year_end_celebration_page','large_holiday_event_page'))
      then case when f.lead_source='large_holiday_event_page' or f.team_size ~ '^(7[5-9]|[89][0-9]|[1-9][0-9]{2,4})(\+|-[0-9]+)?$'
        then 'largeHoliday' else 'holiday' end
    when f.audience_type='corporate' and f.occasion in ('employee appreciation','employee-appreciation') then 'appreciation'
    when f.audience_type='corporate' and f.occasion in ('annual company event','company anniversary') then 'annual'
    when f.audience_type='corporate' and f.occasion in ('retreat','company retreat','offsite','corporate retreat') then 'retreat'
    else 'general' end category
from history h
left join lateral (
  select l.*,count(*) over() matches from forms l
  where l.prospect_id=h.prospect_id and (h.lead_key is not null or h.submission_id is not null)
    and (h.lead_key is null or l.id::text=h.lead_key)
    and (h.submission_id is null or l.submission_id=h.submission_id)
  order by l.id limit 1
) f on true;

create view automation.eddy_retention_timing_holds with (security_invoker=true) as
with checks as materialized (
  select * from automation.eddy_retention_checks
), evidence as materialized (
  select * from automation.eddy_rebooking_sources
), candidates as (
  select 'customer' kind,r.id,c.prospect_id,r.eligible_at due,r.eddy_review_ready_at ready,
    null::timestamptz lost,
    case when c.hold is not null then c.hold
      when v.event_id is null or c.outcome is distinct from 'won' then 'evidence'
      when r.eddy_review_ready_at is not null and r.eddy_review_ready_at not between r.eligible_at and now()
        or r.eligible_at<=now() and r.eddy_review_ready_at is null then 'processor'
    end hold
  from public.rebooking_eligibilities r
  join checks c on c.id=r.completed_deal_id
  left join evidence v on v.event_id=r.completed_event_id and v.client_id=r.client_id
    and v.contact_id=r.client_contact_id and v.deal_id=r.completed_deal_id
    and v.prospect_id=c.prospect_id and v.revision=r.eddy_review_revision and v.due_at=r.eligible_at
  where r.status='pending' and r.eddy_review_revision is not null
  union all
  select 'lost',c.id,c.prospect_id,
    greatest(c.lost_at+interval '24 hours'*greatest(90,cfg.closed_lost_reactivation_days),
             c.lost_at+make_interval(days=>cfg.closed_lost_reactivation_days),d.next_action_due_at),
    null,c.lost_at,
    case when c.hold is not null then c.hold
      when concat_ws(' ',d.lost_reason,d.next_action) ~* '(postpon|defer|later|wait|hold|reach out|follow.up|contact|next |revisit|call back|circle back|delay|declin|do not|don.t|stop|unsubscribe|not interested|not now|opt.out)'
        or (nullif(btrim(d.next_action),'') is not null and d.next_action_due_at is null)
      then 'deferred' end
  from checks c join public.deals d on d.id=c.id
  join public.system_config cfg on cfg.id and cfg.closed_lost_reactivation_days between 14 and 730
  where c.outcome='lost'
)
select kind,id,prospect_id,due,ready,lost,
  case when hold is null and count(*) filter(where hold is null) over(partition by prospect_id)>1
    then 'duplicate' else hold end hold
from candidates;

revoke all on automation.eddy_retention_timing_sources,automation.eddy_retention_timing_holds
  from public,anon,authenticated,service_role;
grant select on automation.eddy_retention_timing_sources,automation.eddy_retention_timing_holds to service_role;

-- Bound the payload and supply the real count so callers fail closed on truncation.
create function public.get_eddy_retention_timing() returns jsonb
language sql stable security invoker set search_path='' set jit=off
set join_collapse_limit=1 set from_collapse_limit=1 set work_mem='1MB' as $$
with candidates as materialized (
  select * from automation.eddy_retention_timing_holds
), history as materialized (
  select * from automation.eddy_retention_timing_sources
), decisions as (
  select c.kind,c.id,c.due,c.ready,c.lost,
    case when c.hold is not null then c.hold
      when c.kind='customer' and (s.id is null or prior.first_id<>s.id) then 'evidence'
      when prior.conflict then 'conflict' end hold,
    prior.events
  from (select * from candidates order by id limit 500) c
  left join history s on c.hold is null and c.kind='customer' and s.id=c.id and s.prospect_id=c.prospect_id
  left join lateral (
    select (array_agg(h.id order by h.completed_at desc,h.id))[1] first_id,
      bool_or(h.category='conflict') conflict,
      jsonb_agg(jsonb_build_object('completed',h.completed_at,'started',h.started_at,
        'scheduled',h.scheduled_start_time,'zone',h.event_timezone,'requested',h.requested,
        'category',h.category) order by h.completed_at desc,h.id) events
    from (select * from history x where x.client_id=s.client_id and x.client_contact_id=s.client_contact_id
      and x.prospect_id=s.prospect_id order by x.completed_at desc,x.id limit 3) h
  ) prior on true
)
select jsonb_build_object('version',1,'asOf',now(),'lostDays',cfg.closed_lost_reactivation_days,
  'total',(select count(*) from candidates),
  'rows',coalesce((select jsonb_agg(case when hold is null then to_jsonb(d)
    else jsonb_build_object('id',id,'kind',kind,'hold',hold) end order by id) from decisions d),'[]'::jsonb))
from public.system_config cfg where cfg.id and cfg.closed_lost_reactivation_days between 14 and 730
$$;
revoke all on function public.get_eddy_retention_timing() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_retention_timing() to service_role;

-- A separate call for the archive owner. Never union requests with customers.
-- Collapse repeat submissions to one clue. Alternative dates are not bookings.
create function public.get_eddy_inquiry_timing() returns jsonb
language sql stable security invoker set search_path='' set jit=off as $$
with archive as materialized (
  select p.id, f.preferred as date,f.zone,
    case when coalesce(d.metadata->'inquiry_review'->'appointment_declined','false'::jsonb)<>'false'::jsonb then 'declined'
      when (d.metadata->'inquiry_review'->'outreach_approved') is distinct from 'false'::jsonb
        or d.metadata->'inquiry_review'->>'category' is distinct from 'previous_inquiry'
        or d.stage is distinct from 'previous_inquiry' or d.outcome is distinct from 'previous_inquiry'
        or dr.classification is distinct from 'previous_inquiry' or f.invalid is not false
        or p.email_normalized is distinct from lower(btrim(p.email)) or nullif(btrim(p.email_normalized),'') is null
        or p.metadata->>'synthetic_test'='true' or d.metadata->>'synthetic_test'='true'
        or exists(select from public.prospects x where x.id<>p.id and x.email_normalized=p.email_normalized)
        or exists(select from public.suppression_list x where x.email_normalized=p.email_normalized)
        or exists(select from public.leads l where l.email_normalized=p.email_normalized and l.unsubscribed)
        or exists(select from public.messages m where m.prospect_id=p.id and m.direction='inbound'
          and m.classification in ('unsubscribe','complaint','legal','not_interested','not_now'))
        then 'contact'
      when exists(select from public.deals x where x.prospect_id=p.id and x.id<>d.id)
        or exists(select from public.tasks x where x.prospect_id=p.id and x.status in ('open','in_progress'))
        or exists(select from public.bookings b where b.prospect_id=p.id and b.status in ('confirmed','held','rescheduled')
          and b.starts_at>=now())
        or exists(select from public.sequence_enrollments x where x.prospect_id=p.id and x.status in ('pending','active','paused'))
        or exists(select from public.production_incidents x where x.prospect_id=p.id and x.status is distinct from 'resolved')
        then 'activity'
      when f.dates>1 or f.zones>1 or f.conflict then 'conflict' end hold
  from public.prospects p
  join public.production_record_classification_status pr on pr.record_type='prospect' and pr.record_id=p.id
    and pr.classification='previous_inquiry'
  left join public.deals d on d.prospect_id=p.id and d.stage='previous_inquiry'
  left join public.production_record_classification_status dr on dr.record_type='deal' and dr.record_id=d.id
  cross join lateral (
    select bool_or(l.status is distinct from 'previous_inquiry' or lr.classification is distinct from 'previous_inquiry'
        or l.unsubscribed is true or (l.context->>'synthetic_test') is not distinct from 'true'
        or (l.email_normalized is not null and l.email_normalized<>p.email_normalized)) invalid,
      min(l.preferred_event_date) filter(where l.lead_source in
        ('holiday_party_money_page','year_end_celebration_page','large_holiday_event_page')) preferred,
      count(distinct l.preferred_event_date) dates,
      min(l.event_timezone) filter(where l.preferred_event_date is not null
        and l.lead_source in ('holiday_party_money_page','year_end_celebration_page','large_holiday_event_page')
        and length(l.event_timezone)<=64 and l.event_timezone ~ '^(UTC|[A-Za-z_]+/[A-Za-z0-9_+/-]+)$') zone,
      count(distinct l.event_timezone) zones,
      bool_or(l.preferred_event_date is not null and (l.alternate_event_date is not null and
        abs(l.alternate_event_date-l.preferred_event_date)>31 or l.created_at is null or (l.created_at at time zone 'UTC')::date>l.preferred_event_date+1)) conflict
    from public.leads l left join public.production_record_classification_status lr
      on lr.record_type='lead' and lr.record_id=l.id where l.prospect_id=p.id
  ) f
  where p.status='previous_inquiry'
)
select jsonb_build_object('version',1,'asOf',now(),'total',(select count(*) from archive),
  'rows',coalesce((select jsonb_agg(case when hold is null then to_jsonb(a)
    else jsonb_build_object('id',id,'hold',hold) end order by id)
    from (select * from archive order by id limit 500) a),'[]'::jsonb))
$$;
revoke all on function public.get_eddy_inquiry_timing() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_inquiry_timing() to service_role;
