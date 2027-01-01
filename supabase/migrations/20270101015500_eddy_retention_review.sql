-- Phase 2A. No backfill, scheduled work, permission to contact or draft creation.
set local lock_timeout='3s';

-- One shared filter for the existing selector and the database writer.
create view public.eddy_signal_prospects with (security_invoker=true) as
select p.id,p.full_name,p.email,p.job_title,p.updated_at
from public.eddy_sales_prospects p
where p.status in ('new','qualified','interested','replied','contacted','nurturing','converted','researching')
  and p.email_normalized=lower(btrim(p.email)) and nullif(p.email_normalized,'') is not null
  and (p.metadata->>'synthetic_test') is distinct from 'true'
  and not exists(select from public.prospects x where x.id<>p.id and x.email_normalized=p.email_normalized)
  and not exists(select from public.suppression_list x where x.email_normalized=p.email_normalized)
  and not exists(select from public.leads l where l.unsubscribed
    and (l.prospect_id=p.id or l.email_normalized=p.email_normalized))
  and not exists(select from public.messages m where m.prospect_id=p.id and m.direction='inbound'
    and m.classification in ('unsubscribe','complaint','legal','not_interested','not_now'))
  and not exists(select from public.deals d where d.prospect_id=p.id and d.stage='previous_inquiry');
revoke all on public.eddy_signal_prospects from public,anon,authenticated,service_role;
grant select on public.eddy_signal_prospects to service_role;

-- Only a yes/no hold for a verified sales deal. Do not expose notes, owners,
-- operations messages, private tables or the owner-only rebooking queue.
create function automation.eddy_retention_game_hold(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists (
    select from public.eddy_sales_deals d where d.id=target
      and not exists (
        select from public.events e
        where (e.id=d.event_id or e.client_id=d.client_id)
          and (exists(select from private.event_rebooking_tasks r
                      where r.event_id=e.id and r.status is distinct from 'cancelled')
            or exists(select from private.operations_issues i
                      where i.event_id=e.id and i.status is distinct from 'resolved'))
      )
  )
$$;
revoke all on function automation.eddy_retention_game_hold(uuid) from public,anon,authenticated,service_role;
grant execute on function automation.eddy_retention_game_hold(uuid) to service_role;

-- Review status only. Missing or changed evidence can never become an authorization.
create view automation.eddy_retention_checks with (security_invoker=true) as
select d.id,d.prospect_id,d.client_id,d.event_id,d.outcome,d.lost_at,d.package_name,
  case
    when p.id is null then 'contact'
    when d.cancelled_at is not null or d.no_show is not false or d.refund_status is distinct from 'none'
      or d.amount_refunded is distinct from 0 or d.metadata->>'synthetic_test'='true'
      or exists(select from public.deals x where (x.prospect_id=d.prospect_id or x.client_id=d.client_id)
        and (x.refund_status is distinct from 'none' or x.amount_refunded is distinct from 0))
      then 'payment'
    when exists(select from public.deals x where (x.prospect_id=d.prospect_id or x.client_id=d.client_id)
      and x.id<>d.id and (x.outcome='open' or x.created_at>=coalesce(d.lost_at,d.won_at)))
      or exists(select from public.bookings b where (b.prospect_id=d.prospect_id or b.email_normalized=lower(btrim(p.email)))
        and (b.status in ('confirmed','rescheduled') or (b.status='held' and b.hold_expires_at>now()))
        and greatest(b.created_at,b.starts_at,b.confirmed_at)>=coalesce(d.lost_at,d.won_at))
      or exists(select from public.events e where e.client_id=d.client_id and e.id is distinct from d.event_id
        and e.status::text is distinct from 'cancelled'
        and greatest(e.created_at,e.scheduled_start_time,e.completed_at)>=coalesce(d.lost_at,d.won_at))
      or exists(select from public.sequence_enrollments s where s.prospect_id=d.prospect_id and s.status in ('pending','active','paused'))
      or exists(select from public.tasks t where (t.prospect_id=d.prospect_id or t.client_id=d.client_id or t.event_id=d.event_id)
        and t.status in ('open','in_progress'))
      or exists(select from public.lifecycle_actions a where (a.prospect_id=d.prospect_id or a.client_id=d.client_id or a.event_id=d.event_id)
        and a.status::text is distinct from 'cancelled' and a.status::text is distinct from 'skipped')
      or exists(select from public.proposals q where q.prospect_id=d.prospect_id
        and (q.status in ('approved','sending','reconcile_required') or
          (q.status='sent' and coalesce(q.sent_at,q.created_at)>=coalesce(d.lost_at,d.won_at))))
      or exists(select from public.eddy_sales_leads l where l.prospect_id=d.prospect_id
        and l.created_at>coalesce(d.lost_at,d.won_at))
      or exists(select from public.messages m where m.prospect_id=d.prospect_id
        and m.direction='inbound' and coalesce(m.received_at,m.created_at)>coalesce(d.lost_at,d.won_at))
      then 'activity'
    when exists(select from public.production_incidents i where (i.deal_id=d.id or i.prospect_id=d.prospect_id)
      and i.status is distinct from 'resolved')
      or automation.eddy_retention_game_hold(d.id) is not false then 'concern'
    when d.outcome='lost' and (d.lost_at<d.created_at or d.won_at is not null
      or d.created_at is null or nullif(btrim(d.lost_reason),'') is null
      or d.lost_reason ~* '(declin|do not|don.t|stop|unsubscribe|complaint|not interested|no contact|not now|opt.out)'
      or exists(select from public.deal_payments dp where dp.deal_id=d.id)
      or exists(select from public.deals x where x.prospect_id=d.prospect_id and x.outcome='won'))
      then 'loss'
    else null end as hold
from public.eddy_sales_deals d
left join public.eddy_signal_prospects p on p.id=d.prospect_id
where (d.stage='closed_lost' and d.outcome='lost' and d.lost_at<=now()) or d.outcome='won';
revoke all on automation.eddy_retention_checks from public,anon,authenticated,service_role;
grant select on automation.eddy_retention_checks to service_role;

-- Keep the existing signal writer and its disabled switch. A direct request,
-- the queue job and the office picker must all respect current classifications.
do $guard$
declare
  writer regprocedure:='automation.record_warm_relationship_signal(uuid,text,text,text,timestamptz,uuid,uuid,text,numeric,jsonb,text)'::regprocedure;
  original text:=pg_get_functiondef(writer);
  anchor constant text:='  select * into v_prospect from public.prospects where id=p_prospect_id;';
  checks constant text:=$checks$
  if not exists(select from public.eddy_signal_prospects where id=p_prospect_id)
    or (p_deal_id is not null and not exists(select from public.eddy_sales_deals d
      where d.id=p_deal_id and d.prospect_id=p_prospect_id))
    or (p_signal_type='closed_lost_reactivation' and not exists(
      select from automation.eddy_retention_checks d
      where d.id=p_deal_id and d.prospect_id=p_prospect_id and d.outcome='lost' and d.hold is null
        and d.lost_at+make_interval(days=>v_config.closed_lost_reactivation_days)<=now()))
  then return jsonb_build_object('recorded',false,'reason','suppressed_or_ineligible_prospect','send_enabled',false);
  end if;
$checks$;
begin
  if array_length(string_to_array(original,anchor),1) is distinct from 2
    or strpos(original,'suppressed_or_ineligible_prospect')=0
    or strpos(original,'eddy_signal_prospects')>0
    or (select prosecdef from pg_proc where oid=writer)
    then raise exception 'Unexpected Warm Signals baseline'; end if;
  execute replace(original,anchor,checks||anchor);
end $guard$;

create function public.get_eddy_retention_review() returns jsonb
language plpgsql stable security invoker set search_path='' set jit=off
set join_collapse_limit=1 set from_collapse_limit=1 set work_mem='1MB' as $brief$
begin
return (
with config as (
  select closed_lost_reactivation_days as days from public.system_config
  where id and closed_lost_reactivation_days between 14 and 730
), checks as materialized (
  select * from automation.eddy_retention_checks
), evidence as materialized (
  select * from automation.eddy_rebooking_sources
), candidates as (
  select 'customer' as kind,r.id,r.eligible_at due,e.completed_at happened,
    c.prospect_id,c.package_name,
    case when r.eddy_review_revision is null then 'legacy'
      when c.id is null or c.outcome<>'won' then 'evidence'
      when c.hold is not null then c.hold
      when v.event_id is null then 'evidence'
      when r.eligible_at>now() then 'waiting'
      when r.eddy_review_ready_at is null or r.eddy_review_ready_at not between r.eligible_at and now() then 'processor'
      else 'review' end reason
  from public.rebooking_eligibilities r
  left join checks c on c.id=r.completed_deal_id
  left join public.events e on e.id=r.completed_event_id
  left join evidence v on v.event_id=r.completed_event_id and v.client_id=r.client_id
    and v.contact_id=r.client_contact_id and v.deal_id=r.completed_deal_id
    and v.revision=r.eddy_review_revision and v.due_at=r.eligible_at
  where r.status='pending'
  union all
  select 'lost',c.id,c.lost_at+make_interval(days=>cfg.days),c.lost_at,
    c.prospect_id,c.package_name,
    case when c.hold is not null then c.hold
      when c.lost_at+make_interval(days=>cfg.days)>now() then 'waiting'
      else 'review' end
  from checks c cross join config cfg where c.outcome='lost'
), ranked as (
  select *,count(*) filter(where reason='review') over(partition by prospect_id) matches
  from candidates
), decisions as materialized (
  select *,case when reason='review' and matches<>1 then 'duplicate' else reason end decision
  from ranked
), sections as (
  select d.kind,d.decision,count(*) total
  from decisions d group by d.kind,d.decision
), cards as (
  select d.kind,d.due,d.happened,d.id,
    left(p.full_name,100) as person,left(co.name,100) as company,left(d.package_name,100) as package
  from decisions d join public.eddy_sales_prospects p on p.id=d.prospect_id
  left join public.companies co on co.id=p.company_id
  where d.decision='review'
  order by d.due,d.id limit 50
)
select jsonb_build_object('version',1,'asOf',now(),'lostDays',cfg.days,
  'sections',coalesce((select jsonb_agg(to_jsonb(s)) from sections s),'[]'::jsonb),
  'cards',coalesce((select jsonb_agg(to_jsonb(c)-'id' order by c.due,c.id) from cards c),'[]'::jsonb))
from config cfg
);
end;
$brief$;
revoke all on function public.get_eddy_retention_review() from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_retention_review() to service_role;
