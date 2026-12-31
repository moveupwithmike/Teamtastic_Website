-- Phase 0D. A delivery is not a sale. No existing record is backfilled.
-- Requires the shared event schema and Eddy's verified sales views.
set local lock_timeout='3s';

do $$
begin
  if not exists (
    select from pg_trigger where tgrelid='public.events'::regclass
      and tgfoid='automation.on_client_event_completed()'::regprocedure
      and tgname='events_client_completion_crm' and tgenabled in ('O','A')
  ) or exists (
    select from (values
      ('automation.on_client_event_completed()'::regprocedure,'660f7f5240d8c74142e34b1d1380b147'),
      ('automation.process_rebooking_eligibilities(integer)'::regprocedure,'80915511b9e8a0bab5934675483c1dfe')
    ) expected(proc,body_hash)
    join pg_proc p on p.oid=expected.proc
    where md5(p.prosrc)<>expected.body_hash or p.prosecdef or p.proowner<>current_user::regrole
      or exists (select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
                 where a.grantee<>p.proowner)
  ) or not (select relrowsecurity from pg_class where oid='public.rebooking_eligibilities'::regclass)
    or not has_schema_privilege('service_role','automation','usage')
    or not has_table_privilege('service_role','public.rebooking_eligibilities','insert')
    or exists (
    select from (values ('anon'),('authenticated')) r(role_name)
    where has_table_privilege(role_name,'public.rebooking_eligibilities','delete,truncate,trigger')
      or has_any_column_privilege(role_name,'public.rebooking_eligibilities','select,insert,update,references')
  ) then
    raise exception 'Shared rebooking baseline missing. Stop and reconcile migrations.';
  end if;
end $$;

-- Only records created from verified evidence get a revision. A null revision
-- keeps legacy imports and historical tests out of the review queue.
alter table public.rebooking_eligibilities
  add column eddy_review_revision text,
  add column eddy_review_ready_at timestamptz;

-- The same evidence is required on completion, during processing and at read
-- time. A changed identity or completed event needs a new human review.
create view automation.eddy_rebooking_sources with (security_invoker=true) as
select e.id event_id,c.id client_id,d.id deal_id,cc.id contact_id,p.id prospect_id,
  e.completed_at+interval '2160 hours' due_at,
  md5(jsonb_build_array(e.id,extract(epoch from e.completed_at),c.id,d.id,
    extract(epoch from d.won_at),p.id,cc.id,p.email_normalized,receipt.id,receipt.amount,extract(epoch from receipt.paid_at))::text) revision
from public.events e
join public.clients c on c.id=e.client_id and c.status='active'
join public.eddy_sales_records cr on cr.record_type='client' and cr.record_id=c.id
join public.eddy_sales_prospects p on p.id=c.primary_prospect_id
join public.eddy_sales_deals d on d.event_id=e.id and d.client_id=c.id and d.prospect_id=p.id
join lateral (
  select pay.id,pay.amount,pay.paid_at from public.eddy_sales_payments pay
  where pay.deal_id=d.id and pay.prospect_id=p.id and pay.amount>0
  order by pay.paid_at,pay.id limit 1
) receipt on true
join public.client_contacts cc on cc.client_id=c.id and cc.portal_role='client_admin'
  and lower(btrim(cc.email))=p.email_normalized
where e.status::text='completed' and e.completed_at<=now() and e.completed_at>=cr.since
  and e.archived_at is null
  and (e.lifecycle_metadata->>'synthetic_test') is distinct from 'true'
  and (e.settings->>'synthetic_test') is distinct from 'true'
  and (d.metadata->>'synthetic_test') is distinct from 'true'
  and (p.metadata->>'synthetic_test') is distinct from 'true'
  and (c.metadata->>'synthetic_test') is distinct from 'true'
  and e.cancelled_at is null and e.no_show_at is null
  and d.outcome='won' and d.stage in ('completed','event_scheduled','deposit_paid')
  and d.won_at<=e.completed_at and d.lost_at is null and d.cancelled_at is null and d.no_show is false
  and d.refund_status='none' and d.amount_refunded=0
  and p.status::text in ('converted','qualified','interested','replied','contacted','nurturing','new')
  and p.email_normalized=lower(btrim(p.email)) and nullif(btrim(p.email_normalized),'') is not null
  and (nullif(btrim(e.contact_email),'') is null or lower(btrim(e.contact_email))=p.email_normalized)
  and not exists (select from public.prospects other where other.id<>p.id
    and other.email_normalized=p.email_normalized)
  and not exists (select from public.client_contacts other where other.client_id=c.id
    and other.id<>cc.id and lower(btrim(other.email))=p.email_normalized)
  and not exists (select from public.deals x where x.event_id=e.id and x.id<>d.id)
  and not exists (select from public.deals x where x.outcome='open'
    and (x.client_id=c.id or x.prospect_id=p.id))
  and not exists (select from public.suppression_list s where s.email_normalized=p.email_normalized)
  and not exists (select from public.leads l where l.unsubscribed is true
    and (l.prospect_id=p.id or l.email_normalized=p.email_normalized))
  and not exists (select from public.bookings b
    where (b.prospect_id=p.id or b.email_normalized=p.email_normalized)
      and b.status in ('confirmed','completed')
      and greatest(b.created_at,b.starts_at,b.confirmed_at)>=e.completed_at)
  and not exists (select from public.events later
    where later.client_id=c.id and later.id<>e.id and later.status::text is distinct from 'cancelled'
      and greatest(later.created_at,later.scheduled_start_time,later.completed_at)>=e.completed_at)
  and not exists (select from public.sequence_enrollments en
    where en.prospect_id=p.id and en.status::text in ('pending','active','paused'));

revoke all on automation.eddy_rebooking_sources from public,anon,authenticated,service_role;
-- Invoker trigger also runs during authorized service-side event writes.
grant select on automation.eddy_rebooking_sources to service_role;

create or replace function automation.on_client_event_completed()
returns trigger language plpgsql security invoker set search_path='' set jit=off as $$
begin
  if new.status::text is distinct from 'completed' or new.client_id is null
    or (tg_op='UPDATE' and old.status::text='completed') then return new; end if;

  -- An otherwise permitted portal update must not need access to CRM data.
  if not has_schema_privilege(current_user,'automation','usage') then return new; end if;
  if not has_table_privilege(current_user,'automation.eddy_rebooking_sources','select')
     then return new; end if;

  insert into public.rebooking_eligibilities
    (client_id,client_contact_id,completed_event_id,completed_deal_id,eligible_at,eddy_review_revision)
  select client_id,contact_id,event_id,deal_id,due_at,revision
  from automation.eddy_rebooking_sources where event_id=new.id
  on conflict (completed_event_id) do nothing;
  return new;
end $$;

-- Never use eligibility status by itself. Re-evaluate changes such as
-- suppression or a new booking even after a review has become due.
create view automation.eddy_due_rebooking_reviews with (security_invoker=true) as
select r.id,r.client_id,r.client_contact_id,r.completed_event_id,r.completed_deal_id,
  s.prospect_id,r.eligible_at,r.eddy_review_ready_at
from public.rebooking_eligibilities r
join automation.eddy_rebooking_sources s on s.event_id=r.completed_event_id
  and s.client_id=r.client_id and s.contact_id=r.client_contact_id
  and s.deal_id=r.completed_deal_id and s.revision=r.eddy_review_revision
  and s.due_at=r.eligible_at
where r.status='pending' and r.eligible_at<=now();

create view automation.eddy_rebooking_review_queue with (security_invoker=true) as
select * from automation.eddy_due_rebooking_reviews where eddy_review_ready_at is not null;
revoke all on automation.eddy_due_rebooking_reviews,automation.eddy_rebooking_review_queue
  from public,anon,authenticated,service_role;

-- Preserve the cron signature. The result counts newly flagged reviews only.
-- A review never authorizes contact. There is deliberately no path from
-- this job to a deal, sequence, draft or sender, even if a sequence is active.
create or replace function automation.process_rebooking_eligibilities(p_limit integer default 25)
returns integer language plpgsql security invoker set search_path='' set jit=off as $$
declare flagged integer;
begin
  with due as (
    select r.id from public.rebooking_eligibilities r
    join automation.eddy_due_rebooking_reviews q on q.id=r.id
    where r.status='pending' and r.eddy_review_ready_at is null
    order by r.eligible_at,r.id
    limit greatest(0,least(coalesce(p_limit,25),100))
    for update of r skip locked
  )
  update public.rebooking_eligibilities r
    set eddy_review_ready_at=now(),updated_at=now()
    from due where r.id=due.id and r.status='pending' and r.eddy_review_ready_at is null;
  get diagnostics flagged=row_count;
  return flagged;
end $$;
revoke all on function automation.process_rebooking_eligibilities(integer),
  automation.on_client_event_completed() from public,anon,authenticated,service_role;
