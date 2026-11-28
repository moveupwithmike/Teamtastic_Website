alter table public.system_config add column if not exists gmail_llm_classification_enabled boolean not null default false;
alter table public.messages add column if not exists classification_method text;
alter table public.messages drop constraint messages_classification_check;
alter table public.messages add constraint messages_classification_check check(classification is null or classification in ('interested','pricing_request','booking_request','objection','not_now','not_interested','question','referral','unsubscribe','out_of_office','complaint','legal','unknown'));

create or replace function automation.handle_inbound_message()
returns trigger language plpgsql security invoker set search_path='' as $$
declare negative boolean; permanent_suppression boolean;
begin
  if new.direction<>'inbound' or new.prospect_id is null then return new; end if;
  negative:=new.classification in ('unsubscribe','not_interested','complaint','legal');
  -- Every reply stops cold outreach, even when classification is uncertain.
  update public.sequence_enrollments set status='stopped_reply',stopped_reason=coalesce(new.classification,'inbound_reply'),next_action_at=null,updated_at=now()
    where prospect_id=new.prospect_id and status in ('pending','active','paused');
  update public.outreach_drafts set status='rejected',approval_notes='Cold outreach stopped after inbound reply '||new.id,updated_at=now()
    where prospect_id=new.prospect_id and status in ('draft','review','approved','failed');
  if negative then
    insert into public.suppression_list(email,reason,source,provider_event_id)
    select address,case when new.classification='unsubscribe' then 'unsubscribe' else 'manual' end,'gmail_reply:'||new.classification,new.provider_message_id
    from (select lower(trim(new.from_address)) address union select email_normalized from public.prospects where id=new.prospect_id) x
    where nullif(address,'') is not null on conflict(email_normalized) do nothing;
    update public.leads set unsubscribed=true,updated_at=now() where prospect_id=new.prospect_id;
  end if;
  select exists(select 1 from public.suppression_list s join public.prospects p on s.email_normalized=p.email_normalized where p.id=new.prospect_id) into permanent_suppression;
  update public.prospects set last_inbound_at=greatest(last_inbound_at,coalesce(new.received_at,new.created_at)),
    status=case when permanent_suppression or status='suppressed' then 'suppressed'
      when new.classification in ('interested','pricing_request','booking_request') then 'interested' else 'replied' end,updated_at=now() where id=new.prospect_id;
  insert into public.tasks(prospect_id,title,description,priority,due_at,assigned_to,source,fingerprint)
  values(new.prospect_id,case when negative then 'Review contact suppression' else 'Review reply: '||coalesce(new.subject,'(no subject)') end,
    'Classification: '||coalesce(new.classification,'unknown')||'. Cold follow-ups stopped. Read the customer message before choosing the next action.',
    case when new.classification in ('complaint','legal') then 'urgent' else 'high' end,
    now()+case when new.classification in ('interested','pricing_request','booking_request','unsubscribe','complaint','legal') then interval '15 minutes' else interval '2 hours' end,
    'michael','inbound_reply','inbound-reply-review:'||new.id)
  on conflict(fingerprint) where fingerprint is not null do nothing;
  return new;
end
$$;

create function public.get_daily_action_queue()
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.rank,q.due_at nulls last,q.id),'[]'::jsonb) from (
    select 'task'::text kind,t.id,t.prospect_id,t.title,t.description,t.priority,t.due_at,t.source,
      case when t.source='inbound_reply' or t.source like 'inbound_lead:%' then 0
        when t.source in ('payment_reconciliation','payment_refund_review','phase4_paid_conversion') then 1
        when t.priority='urgent' then 2 else 3 end rank
    from public.tasks t join public.production_record_classification_status c on c.record_type='task' and c.record_id=t.id and c.classification='production'
    where t.status in ('open','in_progress')
    union all
    select 'deal',d.id,d.prospect_id,coalesce(d.next_action,d.title),'Sales stage: '||d.stage,'high',d.next_action_due_at,'deal_next_action',2
    from public.deals d join public.production_record_classification_status c on c.record_type='deal' and c.record_id=d.id and c.classification='production'
    where d.outcome='open' and d.next_action is not null
    order by rank,due_at nulls last limit 100
  ) q;
$$;
revoke all on function public.get_daily_action_queue() from public,anon,authenticated;
grant execute on function public.get_daily_action_queue() to service_role;

CREATE OR REPLACE FUNCTION public.reserve_email_send(p_message_type text, p_recipient text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  config public.system_config%rowtype;
  normalized_recipient text:=lower(trim(p_recipient));
  daily_cap integer;
  new_count integer;
begin
  select * into config from public.system_config where id=true;
  if config.id is null or not config.master_enabled then
    return jsonb_build_object('allowed',false,'reason','master_kill_switch');
  end if;
  if normalized_recipient = '' then
    return jsonb_build_object('allowed',false,'reason','missing_recipient');
  end if;

  if p_message_type='inbound_confirmation' then
    if config.outbound_auto_paused then return jsonb_build_object('allowed',false,'reason','outbound_auto_paused'); end if;
    if not config.inbound_auto_reply_enabled then return jsonb_build_object('allowed',false,'reason','inbound_auto_reply_disabled'); end if;
    daily_cap:=config.daily_inbound_cap;
  elsif p_message_type='nurture' then
    if config.outbound_auto_paused then return jsonb_build_object('allowed',false,'reason','outbound_auto_paused'); end if;
    if not config.nurture_enabled then return jsonb_build_object('allowed',false,'reason','nurture_disabled'); end if;
    daily_cap:=config.daily_nurture_cap;
  elsif p_message_type='prospecting' then
    if config.outbound_auto_paused then return jsonb_build_object('allowed',false,'reason','outbound_auto_paused'); end if;
    if not config.prospecting_enabled then return jsonb_build_object('allowed',false,'reason','prospecting_disabled'); end if;
    daily_cap:=config.daily_prospecting_cap;
  elsif p_message_type='booking' then
    if not config.booking_email_enabled then return jsonb_build_object('allowed',false,'reason','booking_email_disabled'); end if;
    daily_cap:=config.daily_booking_email_cap;
  elsif p_message_type='proposal' then
    if not config.proposal_email_enabled then return jsonb_build_object('allowed',false,'reason','proposal_email_disabled'); end if;
    daily_cap:=config.daily_proposal_cap;
  elsif p_message_type='internal_notification' then
    if not config.internal_notifications_enabled then return jsonb_build_object('allowed',false,'reason','internal_notifications_disabled'); end if;
    daily_cap:=500;
  else
    return jsonb_build_object('allowed',false,'reason','unsupported_message_type');
  end if;

  if p_message_type='prospecting' and exists(
    select 1 from public.prospects p join public.messages m on m.prospect_id=p.id
    where p.email_normalized=normalized_recipient and m.direction='inbound'
  ) then return jsonb_build_object('allowed',false,'reason','inbound_reply_received'); end if;
  if p_message_type <> 'internal_notification' and exists(
    select 1 from public.suppression_list where email_normalized=normalized_recipient
  ) then
    return jsonb_build_object('allowed',false,'reason','suppressed');
  end if;

  insert into public.email_send_counters(send_date,message_type)
  values(current_date,p_message_type)
  on conflict(send_date,message_type) do nothing;

  update public.email_send_counters
  set reserved_count=reserved_count+1,updated_at=now()
  where send_date=current_date
    and message_type=p_message_type
    and reserved_count<daily_cap
  returning reserved_count into new_count;

  if new_count is null then
    return jsonb_build_object('allowed',false,'reason','daily_cap_reached','cap',daily_cap);
  end if;
  return jsonb_build_object(
    'allowed',true,
    'reason','reserved',
    'count',new_count,
    'cap',daily_cap,
    'suppression_exempt',p_message_type='internal_notification'
  );
end;
$function$
