-- Review only. No grants to browsers and no checkout, holds, sends or scheduled jobs.
set local lock_timeout='3s';

-- Resolve historical contact conflicts inside the private boundary.
create function automation.eddy_closing_separate(deal_key uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists (
    select from eddy_review.historical_contacts h
    where lower(btrim(h.work_email))=p.email_normalized
       or lower(btrim(h.contact_name))=lower(btrim(p.full_name))
       or lower(btrim(h.company_label))=lower(btrim(c.name))
  )
  from public.eddy_sales_deals d join public.eddy_sales_prospects p on p.id=d.prospect_id
  left join public.companies c on c.id=d.company_id
  where d.id=deal_key
$$;
revoke all on function automation.eddy_closing_separate(uuid) from public,anon,authenticated,service_role;
grant execute on function automation.eddy_closing_separate(uuid) to service_role;

create function public.get_eddy_closing_review() returns jsonb
language sql stable security invoker set search_path='' set jit=off
set join_collapse_limit=1 set from_collapse_limit=1 as $closing$
with deals as materialized (
  select d.*,p.first_name,p.email_normalized,c.name company,count(*) over() expected
  from public.eddy_sales_deals d
  join public.eddy_sales_prospects p on p.id=d.prospect_id
  join public.eddy_signal_prospects safe on safe.id=p.id
  left join public.companies c on c.id=d.company_id
  where d.outcome in ('open','won') and d.stage not in ('cancelled','closed_lost','previous_inquiry')
    and d.cancelled_at is null and d.no_show is false and d.metadata->>'synthetic_test' is distinct from 'true'
    and automation.eddy_closing_separate(d.id) is true
    and not exists(select from public.events ex where ex.id=d.event_id
      and (ex.cancelled_at is not null or ex.archived_at is not null or ex.no_show_at is not null))
  order by d.id limit 201
), offers as materialized (
  select q.*,row_number() over(partition by q.deal_id order by q.created_at desc,q.id desc) pos,
    count(*) over(partition by q.deal_id) versions
  from public.eddy_sales_proposals q join deals d on d.id=q.deal_id and d.prospect_id=q.prospect_id
), receipts as materialized (
  select m.deal_id,jsonb_agg(jsonb_build_object('receipt',m.id,'amountCents',round(m.amount*100),
    'state','paid','currency',lower(m.currency),'kind',m.payment_kind) order by m.id) payments,
    bool_and(coalesce(m.prospect_id=d.prospect_id and r.proposal_id is not distinct from q.id
      and r.quoted_total_cents=round(q.price*100) and lower(q.currency)=lower(m.currency)
      and r.deal_id=d.id and r.status='paid' and r.amount_due_now_cents=round(m.amount*100)
      and r.payment_kind=m.payment_kind and lower(r.currency)=lower(m.currency)
      and m.paid_at>=q.created_at and (s.lead_id is null or s.lead_id=r.lead_id)
      and (s.submission_id is null or exists(select from public.eddy_sales_leads l where l.id=r.lead_id
        and l.submission_id=s.submission_id and l.prospect_id=d.prospect_id))
      and r.id is not null and q.id is not null,false)) linked
  from public.eddy_sales_payments m join deals d on d.id=m.deal_id
  left join offers q on q.deal_id=d.id and q.pos=1
  left join public.deal_payments dp on dp.id=m.id
  left join public.stripe_events s on s.id=dp.stripe_event_id
  left join public.payment_requests r on r.id=s.payment_request_id
  group by m.deal_id
), inbox as (
  select count(*)>0 and bool_and(coalesce(status='healthy' and
    last_synced_at between now()-interval '1 hour' and now(),false)) fresh
  from public.mailbox_sync_state where provider='gmail'
), items as (
  select d.id,jsonb_build_object(
    'deal',d.id,'prospect',d.prospect_id,'classification','production','status',d.outcome,
    'first',left(d.first_name,61),'company',left(d.company,121),'lead',l.id,
    'identityConflict',exists(select from public.proposals x where x.deal_id=d.id and x.prospect_id is distinct from d.prospect_id)
      or (q.id is not null and (nullif(d.email_normalized,'') is null or lower(btrim(q.recipient_email)) is distinct from d.email_normalized))
      or (r.lead_id is not null and r.lead_id is distinct from l.id)
      or (d.primary_booking_id is not null and (b.lead_id is null or b.lead_id is distinct from l.id))
      or (l.id is not null and l.email_normalized is distinct from d.email_normalized),
    'deliveryUncertain',exists(select from offers x where x.deal_id=d.id and x.status in ('sending','reconcile_required','send_failed','failed')),
    'openReply',exists(select from public.eddy_sales_messages m where m.prospect_id=d.prospect_id
      and m.direction='inbound' and coalesce(m.received_at,m.created_at)>=coalesce(q.sent_at,q.created_at,d.created_at)),
    'paymentConflict',d.refund_status is distinct from 'none' or d.amount_refunded is distinct from 0
      or (m.payments is not null and m.linked is not true)
      or exists(select from public.deal_payments dp join public.stripe_events s on s.id=dp.stripe_event_id
        where dp.deal_id=d.id and s.livemode and s.payment_status='paid'
          and not exists(select from public.eddy_sales_payments v where v.id=dp.id))
      or exists(select from public.deal_payments dp join public.stripe_events s on s.id=dp.stripe_event_id
        where dp.deal_id=d.id and exists(select from public.refunds f
          where f.stripe_event_id=s.id or f.stripe_payment_intent_id=s.stripe_payment_intent_id))
      or exists(select from public.payment_requests x where x.deal_id=d.id and
        (x.status='mismatch' or (x.status='paid' and not exists(select from public.stripe_events se
          join public.deal_payments pp on pp.stripe_event_id=se.id join public.eddy_sales_payments v on v.id=pp.id
          where se.payment_request_id=x.id and v.deal_id=d.id)))),
    'payments',coalesce(m.payments,'[]'::jsonb),
    'history',coalesce((select jsonb_agg(jsonb_build_object('state',x.status,'at',x.created_at)
      order by x.pos) from offers x where x.deal_id=d.id and x.pos between 2 and 6),'[]'::jsonb),
    'ambiguous',exists(select from offers x where x.deal_id=d.id and x.pos>1 and
      (x.created_at=q.created_at or (x.status in ('sent','approved') and x.expires_on>=(now() at time zone 'UTC')::date)))
      or exists(select from public.payment_requests x where x.deal_id=d.id and x.proposal_id is distinct from q.id
        and x.status in ('active','checkout_created') and x.expires_at>now()),
    'expectedRevision',(select max(x.updated_at) from offers x where x.deal_id=d.id),
    'offer',case when q.id is not null then jsonb_build_object(
      'id',q.id,'deal',q.deal_id,'state',q.status,'revision',q.updated_at,'versions',q.versions,
      'decision',d.decision_date,'expires',q.expires_on,'packageName',left(q.package_name,121),
      'priceApproved',q.status in ('sent','approved') and q.approved_at between q.created_at and now()
        and nullif(btrim(q.approved_by),'') is not null and (q.status<>'sent' or
          (q.sent_at between q.approved_at and now() and nullif(btrim(q.provider_message_id),'') is not null)),
      'approver',lower(btrim(q.approved_by)),
      'kind',r.payment_kind,'currency',lower(q.currency),'totalCents',round(q.price*100),
      'dueCents',r.amount_due_now_cents,'requestValid',r.matches=1 and r.deal_id=d.id and
        r.quoted_total_cents=round(q.price*100) and lower(r.currency)=lower(q.currency)
        and r.created_at between q.created_at and q.approved_at
        and r.pricing_inputs->>'package_name'=q.package_name and r.status in ('active','checkout_created')
        and r.expires_at>now() and (r.expires_at at time zone 'UTC')=q.expires_on+time '23:59:59.999') end,
    'event',case when e.id is not null then jsonb_build_object('id',e.id,'start',e.scheduled_start_time,
      'zone',e.event_timezone,'guests',e.attendee_count,
      'duration',case when r.pricing_inputs->>'duration_minutes' ~ '^[0-9]{1,3}$'
        then (r.pricing_inputs->>'duration_minutes')::integer end) end,
    'hold',case when h.matches=1 and h.prospect_id=d.prospect_id and l.id is not null
      and h.event_id=e.id and l.event_timezone=e.event_timezone
      and exists(select from public.event_capacity_hosts host where host.id=h.host_id
        and host.active is true and host.user_id=e.host_id) then jsonb_build_object(
        'event',h.event_id,'start',h.starts_at,'duration',extract(epoch from h.ends_at-h.starts_at)/60,
        'status',h.status,'until',h.expires_at) end
  ) item
  from deals d left join offers q on q.deal_id=d.id and q.pos=1
  left join receipts m on m.deal_id=d.id
  left join public.eddy_sales_bookings b on b.id=d.primary_booking_id
  left join public.events e on e.id=d.event_id and e.client_id=d.client_id and e.completed_at is null
  left join lateral (select x.*,count(*) over() matches from public.event_capacity_holds x
    where x.deal_id=d.id and x.status in ('tentative','confirmed')
      and (x.expires_at is null or x.expires_at>now()) order by x.id limit 1) h on true
  left join public.eddy_sales_leads l on l.id=h.lead_id and l.prospect_id=d.prospect_id
  left join lateral (select x.*,count(*) over() matches from public.payment_requests x
    where x.proposal_id=q.id order by x.created_at desc,x.id desc limit 1) r on true
)
select jsonb_build_object('version',1,'asOf',now(),'mailboxCurrent',inbox.fresh,
  'expected',coalesce((select max(expected) from deals),0),
  'items',coalesce((select jsonb_agg(item order by id) from items),'[]'::jsonb))
from inbox
$closing$;
revoke all on function public.get_eddy_closing_review() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_closing_review() to service_role;
