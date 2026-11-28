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
  update public.tasks set status='cancelled',updated_at=now()
    where prospect_id=new.prospect_id and status in ('open','in_progress') and fingerprint like 'holiday:followup:%';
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


-- Reconcile already-ingested replies without changing their message history.
update public.tasks t set status='cancelled',updated_at=now()
where t.status in ('open','in_progress') and t.fingerprint like 'holiday:followup:%'
  and exists(select 1 from public.messages m where m.prospect_id=t.prospect_id and m.direction='inbound');
