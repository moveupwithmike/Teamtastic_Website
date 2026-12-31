-- Phase 1A. One read-only statement and one Eastern business day for both screens.
-- Never grant the office client direct access to the private review queue.
set local lock_timeout = '3s';

create function public.get_eddy_morning_sales_brief() returns jsonb
language plpgsql stable security invoker set search_path='' set jit=off
-- Bound planning cost when PostgreSQL expands the nested sales projections.
set join_collapse_limit=1 set from_collapse_limit=1 set work_mem='1MB' as $brief$
begin
return (
with clock as (
  select now() as observed,(now() at time zone 'America/New_York')::date as today
), bounds as (
  select *,today::timestamp at time zone 'America/New_York' as midnight,
    (today+1)::timestamp at time zone 'America/New_York' as tomorrow from clock
), inbox as (
  select count(*)>0 and bool_and(coalesce(status='healthy' and
    last_synced_at between now()-interval '1 hour' and now(),false)) as current_sync
  from public.mailbox_sync_state where provider='gmail'
), messages as materialized (
  select prospect_id,direction,classification,classification_confidence,received_at,sent_at,message_type,status,id
  from public.eddy_sales_messages
), inbound as (
  select distinct on (prospect_id) prospect_id,classification,classification_confidence,received_at
  from messages where direction='inbound' and received_at<=now()
  order by prospect_id,received_at desc,id
), replies as (
  select prospect_id,max(sent_at) as answered_at from messages
  where direction='outbound' and message_type in ('manual','proposal','sales_response')
    and sent_at<=now() and status not in ('failed','bounced','cancelled')
  group by prospect_id
), people as materialized (
  select p.id,p.full_name,c.name as company,p.email_normalized,p.status,
    i.classification,i.classification_confidence,i.received_at,a.answered_at,
    coalesce(p.status in ('suppressed','not_interested','disqualified','previous_inquiry'),true)
      or nullif(trim(p.email_normalized),'') is null
      or coalesce(i.classification in ('unsubscribe','complaint','legal','not_interested','not_now','out_of_office'),false)
      or exists(select from public.suppression_list s where s.email_normalized=p.email_normalized)
      or exists(select from public.leads l where l.unsubscribed and
        (l.prospect_id=p.id or l.email_normalized=p.email_normalized))
      or exists(select from public.prospects other where other.id<>p.id and other.email_normalized=p.email_normalized)
      as blocked
  from public.eddy_sales_prospects p
  left join public.companies c on c.id=p.company_id
  left join inbound i on i.prospect_id=p.id
  left join replies a on a.prospect_id=p.id
), deals as materialized (
  select d.id,d.prospect_id,d.client_id,d.event_id,d.stage,d.outcome,d.created_at,d.won_at,
    d.package_name,d.next_action_due_at,d.decision_date,d.primary_booking_id,
    coalesce(d.metadata->>'latest_holiday_lead_id',d.metadata->>'lead_id') as lead_key
  from public.eddy_sales_deals d
  where d.cancelled_at is null and d.no_show is false and d.stage not in ('cancelled','closed_lost')
    and (d.metadata->>'synthetic_test') is distinct from 'true'
), payments as materialized (
  select deal_id,prospect_id from public.eddy_sales_payments
), paid as materialized (
  select distinct d.client_id,d.prospect_id,d.event_id from deals d
  join payments x on x.deal_id=d.id and x.prospect_id=d.prospect_id
  where d.outcome='won' and d.won_at<=now() and d.client_id is not null
), work as materialized (
  select t.id,t.prospect_id,t.client_id,t.event_id,t.source,t.priority,t.created_at,t.due_at,
    case when t.source like 'inbound_lead:%' then split_part(t.source,':',2)
      when t.source in ('holiday_sla','holiday_sla_escalation') then coalesce(split_part(t.fingerprint,':',-1),'')
    end as lead_key
  from public.eddy_sales_tasks t cross join bounds b
  where t.status in ('open','in_progress') and (t.due_at<b.tomorrow or (t.due_at is null and t.priority='urgent'))
    and coalesce(t.source,'') not in ('manual_apollo_enrichment','production_incident','launch_watchlist')
), urgent as (
  -- A payment or service problem stays visible for internal review even on contact hold.
  select distinct on (p.id,t.event_id) p.id as person,t.event_id,t.due_at,t.created_at,
    case when t.source in ('payment_reconciliation','payment_refund_review') then 'payment' else 'service' end as reason
  from work t join paid p0 on (t.prospect_id=p0.prospect_id or (t.prospect_id is null and t.client_id=p0.client_id))
    and (t.client_id is null or t.client_id=p0.client_id) and (t.event_id is null or t.event_id=p0.event_id)
  join people p on p.id=p0.prospect_id
  where (t.priority='urgent' or t.source in ('payment_reconciliation','payment_refund_review'))
    and t.lead_key is null and coalesce(t.source,'') not in ('native_booking','inbound_reply')
  order by p.id,t.event_id,t.due_at,t.id
), forms as materialized (
  select l.id,l.prospect_id,l.company,l.occasion,l.package_interest,l.preferred_event_date,
    l.created_at,l.status,coalesce(l.lead_score_override,l.lead_score) as score
  from public.eddy_sales_leads l cross join bounds b
  where l.created_at<=b.observed and not coalesce(l.unsubscribed,false)
    and not exists(select from public.suppression_list s where s.email_normalized=l.email_normalized)
    and coalesce(l.status,'') not in ('converted','closed','lost','disqualified','unsubscribed','cancelled')
    and coalesce(greatest(l.preferred_event_date,l.alternate_event_date),b.today)>=b.today
), open_deals as (
  select d.* from deals d where outcome='open'
), opportunities as (
  -- Match explicit inquiry links first. Do not combine unrelated events by company.
  select d.prospect_id,d.id as deal_id,l.id as form_id
  from open_deals d left join lateral (
    select f.id from forms f where f.prospect_id=d.prospect_id and
      (f.id::text=d.lead_key or (d.lead_key is null and
        (select count(*) from forms other where other.prospect_id=d.prospect_id)=1))
    limit 1
  ) l on true
  union all
  select f.prospect_id,null,f.id from forms f
  where not exists(select from deals d where d.prospect_id=f.prospect_id and
    (d.lead_key=f.id::text or (d.lead_key is null and d.outcome='open' and
      (select count(*) from forms other where other.prospect_id=f.prospect_id)=1)))
    and not exists(select from public.deals d where d.prospect_id=f.prospect_id
      and (d.outcome<>'open' or d.cancelled_at is not null) and d.updated_at>=f.created_at)
  union all
  select p.id,null,null from people p
  where not exists(select from public.deals d where d.prospect_id=p.id)
    and not exists(select from forms f where f.prospect_id=p.id)
    and (p.received_at is not null or exists(select from work t where t.prospect_id=p.id))
), calls as materialized (
  select outcome_deal_id,prospect_id,ends_at from public.eddy_pending_call_outcomes
), appointments as materialized (
  select id,prospect_id,lead_id,created_at,starts_at from public.eddy_sales_bookings
  where status in ('confirmed','completed') and cancelled_at is null and rescheduled_to_id is null
), responses as materialized (
  select id,lead_id,deal_id,prospect_id,recipient_email,status,updated_at from public.eddy_sales_response_drafts
), current_offers as materialized (
  select distinct on (deal_id) deal_id,prospect_id,status,sent_at,expires_on,
    nullif(trim(provider_message_id),'') is not null as accepted,lower(trim(recipient_email)) as recipient
  from public.eddy_sales_proposals order by deal_id,created_at desc,id desc
), candidates as (
  select o.*,count(*) over(partition by o.prospect_id) as opportunities
  from opportunities o
), facts as materialized (
  select p.id as person,o.deal_id,o.form_id,coalesce(l.company,p.company) as company,
    coalesce(l.package_interest,d.package_name,l.occasion) as interest,l.preferred_event_date as event_date,
    l.created_at as submitted,l.score,d.stage,p.received_at,p.answered_at,p.classification,
    d.next_action_due_at,d.decision_date,task.due_at as task_due,task.task_time,call.ends_at as call_ended,
    q.status as offer_status,q.sent_at,q.expires_on,
    q.status='sent' and q.sent_at<=b.observed and q.accepted and q.recipient=p.email_normalized as sent,
    l.status='qualified' or d.stage='qualified' or p.status='qualified'
      or (l.score>=70 and (l.package_interest is not null or l.preferred_event_date is not null)) as qualified,
    o.opportunities=1 and p.received_at>coalesce(p.answered_at,'-infinity')
      and p.received_at>=coalesce(l.created_at,d.created_at,'-infinity')
      and p.classification in ('pricing_request','booking_request','interested')
      and p.classification_confidence>=0.75 as hot,
    exists(select from appointments x where x.prospect_id=p.id
      and (x.lead_id=l.id or x.id=d.primary_booking_id or o.opportunities=1)
      and greatest(x.created_at,x.starts_at)>=coalesce(l.created_at,d.created_at,'-infinity')) booked,
    draft.status as draft_status,draft.updated_at as draft_at
  from candidates o join people p on p.id=o.prospect_id cross join bounds b
  left join forms l on l.id=o.form_id
  left join open_deals d on d.id=o.deal_id
  left join current_offers q on q.deal_id=o.deal_id and q.prospect_id=p.id
  left join calls call on call.outcome_deal_id=d.id and call.prospect_id=p.id
  left join lateral (
    select min(t.due_at) as due_at,min(t.created_at) as task_time
    from work t
    where t.prospect_id=p.id and (t.lead_key=l.id::text or (t.lead_key is null and o.opportunities=1))
      and (t.event_id is null or t.event_id=d.event_id)
      and (t.client_id is null or t.client_id=d.client_id)
      and coalesce(t.source,'') not in ('native_booking','payment_reconciliation','payment_refund_review')
      and (p.answered_at is null or t.created_at>p.answered_at)
      and (t.source in ('holiday_sla','holiday_sla_escalation') and
        (p.received_at>=t.created_at or d.decision_date<b.today)) is not true
  ) task on true
  left join lateral (
    select r.status,r.updated_at from responses r
    where (r.lead_id=o.form_id or r.deal_id=o.deal_id)
      and (r.lead_id is null or r.lead_id=o.form_id) and (r.deal_id is null or r.deal_id=o.deal_id)
      and (r.prospect_id is null or r.prospect_id=p.id)
      and lower(trim(r.recipient_email))=p.email_normalized
    order by r.updated_at desc,r.id desc limit 1
  ) draft on true
  where not p.blocked and p.status<>'converted'
    and (l.id is not null or d.lead_key is null)
    and (d.id is null or d.decision_date is null or d.decision_date>=b.today or q.status='sent')
    and not exists(select from urgent u where u.person=p.id and (u.event_id is null or u.event_id=d.event_id))
    and (d.id is null or not exists(select from payments pay where pay.deal_id=d.id))
), decisions as (
  select f.*,case
    when call_ended is not null then 'call'
    when sent and (expires_on<b.today or decision_date<b.today) then 'expired'
    when sent and received_at>=sent_at and received_at>coalesce(answered_at,'-infinity') then 'response'
    when sent and coalesce(expires_on,decision_date)>=b.today and stage in ('proposal_sent','decision_pending') then 'decision'
    when offer_status in ('sent','sending','send_failed','reconcile_required','failed') then 'verify'
    when booked and coalesce(stage,'new_lead') in ('new_lead','qualified','call_booked') then null
    when hot and received_at>=b.midnight and coalesce(stage,'new_lead') in ('new_lead','qualified') then 'intent'
    when qualified and submitted>=b.midnight and coalesce(stage,'new_lead') in ('new_lead','qualified')
      and coalesce(answered_at,'-infinity')<submitted then 'qualified'
    when hot then 'reply'
    when task_time is not null or (next_action_due_at<b.tomorrow and
      coalesce(answered_at,'-infinity')<next_action_due_at) then 'due'
    when qualified and submitted<b.midnight and coalesce(stage,'new_lead') in ('new_lead','qualified')
      and coalesce(answered_at,'-infinity')<submitted then 'unresolved'
  end as reason
  from facts f cross join bounds b
), sales as (
  select case when reason in ('qualified','intent') then 'inquiries'
      when reason='decision' then 'proposals' else 'followups' end as category,
    person,coalesce(deal_id,form_id,person) as item,company,interest,event_date,reason,
    case when reason in ('intent','reply','response') then received_at
      when reason in ('qualified','unresolved') then submitted
      when reason='call' then call_ended
      when reason in ('expired','verify','decision') then sent_at
      else task_time end as evidence_at,
    least(task_due,next_action_due_at) as due_at,least(expires_on,decision_date) as deadline,
    case when reason in ('qualified','unresolved') then score end as score,
    case when reason in ('verify','expired') or draft_status in ('send_failed','sending','reconcile_required') then 'uncertain'
      when reason='decision' then 'sent'
      when offer_status in ('approved','draft') then 'proposal'
      when draft_status='draft' and draft_at>=greatest(received_at,submitted,answered_at,call_ended) then 'draft'
      when draft_status='draft' then 'stale' else 'none' end as communication
  from decisions where reason is not null
), verified_events as materialized (
  select event_id,client_id,contact_id,deal_id,prospect_id,revision,due_at
  from automation.eddy_rebooking_sources
), repeat_reviews as (
  -- Same read-time conditions as Phase 0D, including the original evidence revision.
  -- The invoker already has SELECT on both inputs. The owner-only views stay private.
  select s.prospect_id as person,r.completed_event_id as item,r.eligible_at
  from public.rebooking_eligibilities r
  join verified_events s on s.event_id=r.completed_event_id
    and s.client_id=r.client_id and s.contact_id=r.client_contact_id
    and s.deal_id=r.completed_deal_id and s.revision=r.eddy_review_revision
    and s.due_at=r.eligible_at
  join people p on p.id=s.prospect_id and not p.blocked
  where r.status='pending' and r.eligible_at<=now() and r.eddy_review_ready_at is not null
    and not exists(select from urgent u where u.person=p.id)
    and not exists(select from sales x where x.person=p.id)
), research as (
  select p.id as person,p.full_name,c.name as company,min(t.created_at) as evidence_at,min(t.due_at) as due_at
  from public.tasks t join public.eddy_review_directory p on p.id=t.prospect_id
  join public.production_record_classification_status cl on cl.record_id=t.id and cl.record_type='task'
  left join public.latest_production_record_classifications x on x.record_id=t.id and x.record_type='task'
  left join public.companies c on c.id=p.company_id
  where p.review_classification='research_seed' and cl.classification='research_seed'
    and (x.record_id is null or x.classification='research_seed')
    and t.source='manual_apollo_enrichment' and t.status in ('open','in_progress')
    and p.status not in ('converted','suppressed','disqualified','not_interested','previous_inquiry')
    and not exists(select from public.deals d where d.prospect_id=p.id)
    and not exists(select from public.leads l where l.prospect_id=p.id or l.email_normalized=p.email_normalized)
    and not exists(select from public.prospects other where other.id<>p.id and other.email_normalized=p.email_normalized)
    and not exists(select from public.suppression_list sl where sl.email_normalized=p.email_normalized)
  group by p.id,p.full_name,c.name
), combined as (
  select s.*,p.full_name from sales s join people p on p.id=s.person
  union all
  select 'customers',u.person,coalesce(u.event_id,u.person),p.company,null,null,u.reason,u.created_at,
    u.due_at,null,null,'hold',p.full_name from urgent u join people p on p.id=u.person
  union all
  select 'previous',r.person,r.item,p.company,null,null,'cooldown',r.eligible_at,null,null,null,'hold',p.full_name
    from repeat_reviews r join people p on p.id=r.person
  union all
  select 'research',person,person,company,null,null,'research',evidence_at,due_at,null,null,'hold',full_name from research
), ranked as (
  select *,row_number() over(partition by category order by
    case when reason in ('response','reply','verify') then 0 else 1 end,
    due_at nulls last,deadline nulls last,evidence_at,person,item) as position
  from combined
), sections as (
  select category,count(*) as total,jsonb_agg(jsonb_build_object(
    'name',left(full_name,100),'company',left(company,100),'interest',left(interest,100),
    'eventDate',event_date,'reason',reason,'evidenceAt',evidence_at,'dueAt',due_at,
    'deadline',deadline,'score',score,'communication',communication
  ) order by position) filter(where position<=12) as cards from ranked group by category
)
select jsonb_build_object('version',1,'asOf',now(),'mailboxCurrent',(select current_sync from inbox),
  'sections',coalesce((select jsonb_object_agg(category,jsonb_build_object('total',total,'cards',cards))
    from sections),'{}'::jsonb))
where exists(select from public.system_config where id)
);
end;
$brief$;

revoke all on function public.get_eddy_morning_sales_brief() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_morning_sales_brief() to service_role;
