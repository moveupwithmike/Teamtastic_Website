-- Keep operational incidents on the incident screen. Preserve customer task IDs, ranks and API shape.
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.get_daily_action_queue()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.rank,q.due_at nulls last,q.id),'[]'::jsonb) from (
    select 'task'::text kind,t.id,t.prospect_id,t.title,t.description,t.priority,t.due_at,t.source,
      case when t.source='inbound_reply' or t.source like 'inbound_lead:%' then 0
        when t.source in ('payment_reconciliation','payment_refund_review','phase4_paid_conversion') then 1
        when t.priority='urgent' then 2 else 3 end rank
    from public.tasks t join public.production_record_classification_status c on c.record_type='task' and c.record_id=t.id and c.classification='production'
    where t.status in ('open','in_progress')
      and t.source is distinct from 'production_incident'
    union all
    select 'deal',d.id,d.prospect_id,coalesce(d.next_action,d.title),'Sales stage: '||d.stage,'high',d.next_action_due_at,'deal_next_action',2
    from public.deals d join public.production_record_classification_status c on c.record_type='deal' and c.record_id=d.id and c.classification='production'
    where d.outcome='open' and d.next_action is not null
    order by rank,due_at nulls last limit 100
  ) q;
$function$
;
revoke execute on function public.get_daily_action_queue() from public, anon, authenticated;
grant execute on function public.get_daily_action_queue() to service_role;

-- Owner review only. No CRM references, automation triggers, publishing or API access.
create schema eddy_review;
revoke all on schema eddy_review from public, anon, authenticated, service_role;
create table eddy_review.historical_contacts (
  workbook_sha256 text not null check (workbook_sha256 ~ '^[0-9a-f]{64}$'),
  source_row integer not null check (source_row >= 8),
  company_group integer check (company_group > 0),
  company_label text,
  contact_name text,
  work_email text,
  event_partner text,
  record_date date not null,
  source_status text not null check (source_status in ('Verify details','Find work email','On hold')),
  evidence_match text not null check (evidence_match in ('name','email','unmatched','unavailable')),
  review_status text not null default 'pending' check (review_status in ('pending','buyer','organizer','participant','unknown','exclude','hold')),
  staged_at timestamptz not null default now(),
  primary key (workbook_sha256, source_row),
  check (source_status <> 'On hold' or review_status='hold')
);
alter table eddy_review.historical_contacts enable row level security;
revoke all on eddy_review.historical_contacts from public, anon, authenticated, service_role;
