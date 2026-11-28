-- Restore only the contracts used by existing Eddy cancellation/certification
-- paths. No sending/publishing/advertising switch, cron, event status or refund
-- provider command is enabled or changed by this migration.
alter table public.events
  add column if not exists cancellation_reason text,
  add column if not exists no_show_at timestamptz,
  add column if not exists no_show_marked_by text;
alter table public.deals
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancellation_reason text,
  add column if not exists no_show boolean not null default false,
  add column if not exists refund_eligible_percent integer check (refund_eligible_percent between 0 and 100),
  add column if not exists refund_eligible_amount numeric(12,2) check (refund_eligible_amount >= 0);
alter table public.deals drop constraint if exists deals_stage_check;
alter table public.deals add constraint deals_stage_check check (stage in (
  'new_lead','qualified','call_booked','call_completed','proposal_needed','proposal_sent',
  'decision_pending','deposit_paid','event_scheduled','completed','rebooking','closed_lost','cancelled'
));

create or replace function public.record_hosted_event_cancellation(
  p_deal_id uuid,
  p_actor text,
  p_reason text,
  p_no_show boolean default false,
  p_refund_eligible_percent integer default null,
  p_refund_eligible_amount_cents integer default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deal_record public.deals%rowtype;
begin
  if nullif(trim(p_actor),'') is null or nullif(trim(p_reason),'') is null then
    raise exception 'Actor and cancellation reason are required' using errcode='22023';
  end if;
  if p_refund_eligible_percent not between 0 and 100 or p_refund_eligible_amount_cents < 0
    or (p_no_show and (coalesce(p_refund_eligible_percent,0)<>0 or coalesce(p_refund_eligible_amount_cents,0)<>0)) then
    raise exception 'Invalid cancellation refund eligibility' using errcode='22023';
  end if;
  select * into deal_record from public.deals where id = p_deal_id for update;
  if deal_record.id is null then
    return jsonb_build_object('recorded', false, 'reason', 'deal_not_found');
  end if;
  if deal_record.stage in ('cancelled', 'closed_lost') then
    return jsonb_build_object('recorded', false, 'reason', 'already_cancelled', 'deal_id', deal_record.id);
  end if;

  update public.deals set
    stage = 'cancelled',
    cancelled_at = now(),
    cancellation_reason = p_reason,
    no_show = p_no_show,
    refund_eligible_percent = p_refund_eligible_percent,
    refund_eligible_amount = case when p_refund_eligible_amount_cents is null then null
      else round(p_refund_eligible_amount_cents::numeric / 100, 2) end,
    stage_source = 'office_cancellation',
    stage_source_id = p_actor,
    updated_at = now()
  where id = p_deal_id;

  if deal_record.event_id is not null then
    update public.events set
      cancelled_at = coalesce(cancelled_at, now()),
      cancellation_reason = coalesce(cancellation_reason, p_reason),
      no_show_at = case when p_no_show then coalesce(no_show_at, now()) else no_show_at end,
      no_show_marked_by = case when p_no_show then coalesce(no_show_marked_by, p_actor) else no_show_marked_by end,
      updated_at = now()
    where id = deal_record.event_id;
  end if;

  if coalesce(p_refund_eligible_amount_cents, 0) > 0 then
    insert into public.tasks(
      prospect_id, client_id, event_id, title, description, priority, due_at, source, fingerprint
    ) values (
      deal_record.prospect_id, deal_record.client_id, deal_record.event_id,
      'Issue Stripe refund: $' || to_char(p_refund_eligible_amount_cents / 100.0, 'FM999999990.00')
        || ' (' || p_refund_eligible_percent || '%) — ' || deal_record.title,
      'Cancellation policy calculated this refund based on time-to-event. This system does not '
        || 'auto-refund — issue it manually in Stripe once confirmed. Reason given: '
        || coalesce(nullif(trim(p_reason), ''), 'not provided'),
      'urgent', now(), 'hosted_event_cancellation',
      'cancellation_refund_task:' || deal_record.id::text
    ) on conflict (fingerprint) where fingerprint is not null do nothing;
  end if;

  insert into public.agent_log(agent_name, action, outcome, decision)
  values ('office-cancellation', 'cancel_hosted_event', 'completed', jsonb_build_object(
    'deal_id', deal_record.id, 'actor', p_actor, 'no_show', p_no_show,
    'refund_eligible_percent', p_refund_eligible_percent,
    'refund_eligible_amount_cents', p_refund_eligible_amount_cents
  ));

  return jsonb_build_object('recorded', true, 'deal_id', deal_record.id, 'event_id', deal_record.event_id);
end;
$$;

revoke all on function public.record_hosted_event_cancellation(uuid, text, text, boolean, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_hosted_event_cancellation(uuid, text, text, boolean, integer, integer)
  to service_role;


-- Append-only provider evidence: acceptance is not proof of inbox delivery.
create table public.email_delivery_evidence (
  id uuid primary key default gen_random_uuid(),
  provider_message_id text not null check (length(trim(provider_message_id)) between 1 and 300),
  evidence_stage text not null check (evidence_stage in ('api_accepted','provider_delivered','provider_bounced','provider_complained')),
  evidence_source text not null check (evidence_source in ('resend_api','resend_webhook')),
  source_event_id text not null check (length(trim(source_event_id)) between 1 and 300),
  evidence_reference text not null check (length(trim(evidence_reference)) between 1 and 1000),
  observed_at timestamptz not null default now(),
  recorded_by text not null check (length(trim(recorded_by)) between 1 and 300),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object'),
  created_at timestamptz not null default now(),
  unique(evidence_source,source_event_id,evidence_stage),
  check ((evidence_stage='api_accepted' and evidence_source='resend_api')
    or (evidence_stage<>'api_accepted' and evidence_source='resend_webhook'))
);
create index email_delivery_evidence_message_idx on public.email_delivery_evidence(provider_message_id,evidence_stage,observed_at);
alter table public.email_delivery_evidence enable row level security;
revoke all on public.email_delivery_evidence from public,anon,authenticated;
grant select,insert on public.email_delivery_evidence to service_role;

create function public.record_email_delivery_evidence(
  p_provider_message_id text,p_evidence_stage text,p_evidence_source text,p_source_event_id text,
  p_evidence_reference text,p_recorded_by text,p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare existing public.email_delivery_evidence%rowtype;
begin
  insert into public.email_delivery_evidence(provider_message_id,evidence_stage,evidence_source,source_event_id,evidence_reference,recorded_by,metadata)
  values(p_provider_message_id,p_evidence_stage,p_evidence_source,p_source_event_id,p_evidence_reference,p_recorded_by,p_metadata)
  on conflict(evidence_source,source_event_id,evidence_stage) do nothing;
  select * into existing from public.email_delivery_evidence where evidence_source=p_evidence_source and source_event_id=p_source_event_id and evidence_stage=p_evidence_stage;
  if existing.provider_message_id is distinct from p_provider_message_id
    or existing.metadata is distinct from p_metadata then
    raise exception 'Conflicting delivery evidence replay' using errcode='22023';
  end if;
  return jsonb_build_object('recorded',true,'evidence_id',existing.id,'evidence_stage',existing.evidence_stage);
end $$;
revoke all on function public.record_email_delivery_evidence(text,text,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.record_email_delivery_evidence(text,text,text,text,text,text,jsonb) to service_role;

-- The existing server route inserts only after verifying the Resend signature.
-- Persist its delivery evidence in the same transaction as that signed receipt.
create function automation.capture_resend_delivery_evidence()
returns trigger language plpgsql security invoker set search_path='' as $$
declare stage text;
begin
 stage:=case new.event_type when 'email.delivered' then 'provider_delivered'
   when 'email.bounced' then 'provider_bounced' when 'email.complained' then 'provider_complained' end;
 if stage is not null and nullif(new.provider_message_id,'') is not null then
   perform public.record_email_delivery_evidence(new.provider_message_id,stage,'resend_webhook',new.svix_id,
     'svix://'||new.svix_id,'server:resend-webhook','{}'::jsonb);
 end if;
 return new;
end $$;
revoke all on function automation.capture_resend_delivery_evidence() from public,anon,authenticated;
grant execute on function automation.capture_resend_delivery_evidence() to service_role;
create trigger resend_delivery_evidence after insert on public.resend_webhook_events
for each row execute function automation.capture_resend_delivery_evidence();
