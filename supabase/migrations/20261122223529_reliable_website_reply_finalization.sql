-- Website replies only. No sender, worker, Game/Host table or automation switch changes.
alter table public.sales_response_drafts drop constraint sales_response_drafts_status_check;
alter table public.sales_response_drafts add constraint sales_response_drafts_status_check
  check (status in ('draft','sending','sent','send_failed','rejected','reconcile_required'));

create or replace function public.finalize_sales_response_send(
  p_response_id uuid, p_provider_message_id text, p_from_address text,
  p_subject text, p_body_text text, p_sent_at timestamptz, p_actor text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  r public.sales_response_drafts%rowtype;
  existing public.messages%rowtype;
begin
  if nullif(btrim(p_provider_message_id),'') is null or nullif(btrim(p_from_address),'') is null or p_sent_at is null then
    return jsonb_build_object('finalized',false,'reason','delivery_evidence_required');
  end if;
  select * into r from public.sales_response_drafts where id=p_response_id for update;
  if r.id is null then return jsonb_build_object('finalized',false,'reason','response_not_found'); end if;
  if r.status not in ('sending','reconcile_required','sent') then
    return jsonb_build_object('finalized',false,'reason','response_not_finalizable');
  end if;
  if r.subject is distinct from p_subject or r.body_text is distinct from p_body_text or
     (r.provider_message_id is not null and r.provider_message_id is distinct from p_provider_message_id) then
    return jsonb_build_object('finalized',false,'reason','delivery_evidence_mismatch');
  end if;
  if exists(select 1 from public.sales_response_drafts where id<>r.id and provider_message_id=p_provider_message_id)
     or exists(select 1 from public.proposals where provider_message_id=p_provider_message_id) then
    return jsonb_build_object('finalized',false,'reason','provider_message_conflict');
  end if;
  select * into existing from public.messages where provider='resend' and provider_message_id=p_provider_message_id;
  if existing.id is not null and (existing.prospect_id is distinct from r.prospect_id or existing.to_addresses is distinct from array[r.recipient_email] or existing.subject is distinct from p_subject or existing.body_text is distinct from p_body_text) then
    return jsonb_build_object('finalized',false,'reason','provider_message_conflict');
  end if;
  if r.status='sent' then
    if r.provider_message_id=p_provider_message_id and existing.id is not null then
      return jsonb_build_object('finalized',true,'duplicate',true);
    end if;
    return jsonb_build_object('finalized',false,'reason','delivery_evidence_mismatch');
  end if;
  if existing.id is null then
    insert into public.messages(prospect_id,direction,message_type,provider,provider_message_id,from_address,to_addresses,subject,body_text,status,sent_at)
    values(r.prospect_id,'outbound','manual','resend',p_provider_message_id,p_from_address,array[r.recipient_email],p_subject,p_body_text,'sent',p_sent_at);
  end if;
  insert into public.sales_response_revisions(response_id,revision_type,subject,body_text,actor,metadata)
  values(r.id,'sent',p_subject,p_body_text,left(coalesce(p_actor,'office'),200),jsonb_build_object('provider_message_id',p_provider_message_id));
  update public.sales_response_drafts set status='sent',provider_message_id=p_provider_message_id,sent_at=p_sent_at,last_error=null where id=r.id;
  update public.tasks set status='completed',updated_at=now()
    where source='sales_response_reconciliation' and fingerprint='sales-response:reconcile:'||r.id and status in ('open','in_progress');
  insert into public.agent_log(agent_name,action,outcome,prospect_id,decision)
  values('office','send_sales_response','completed',r.prospect_id,jsonb_build_object('response_id',r.id,'provider_message_id',p_provider_message_id,'actor',left(coalesce(p_actor,'office'),200)));
  return jsonb_build_object('finalized',true);
end;
$$;
revoke all on function public.finalize_sales_response_send(uuid,text,text,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.finalize_sales_response_send(uuid,text,text,text,text,timestamptz,text) to service_role;

-- Bind proposal receipts to their approved content and recipient as well.
CREATE OR REPLACE FUNCTION public.finalize_proposal_send(p_proposal_id uuid, p_provider_message_id text, p_from_address text, p_subject text, p_body_text text, p_sent_at timestamp with time zone, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  proposal_record public.proposals%rowtype;
begin
  if nullif(btrim(p_provider_message_id),'') is null or nullif(btrim(p_from_address),'') is null or p_sent_at is null then
    return jsonb_build_object('finalized',false,'reason','delivery_evidence_required');
  end if;
  select * into proposal_record from public.proposals
  where id=p_proposal_id for update;
  if proposal_record.id is null then
    return jsonb_build_object('finalized',false,'reason','proposal_not_found');
  end if;
  if proposal_record.subject is distinct from p_subject or proposal_record.body_text is distinct from p_body_text or
     (proposal_record.provider_message_id is not null and proposal_record.provider_message_id is distinct from p_provider_message_id) then
    return jsonb_build_object('finalized',false,'reason','delivery_evidence_mismatch');
  end if;
  if exists(select 1 from public.proposals where id<>p_proposal_id and provider_message_id=p_provider_message_id)
     or exists(select 1 from public.sales_response_drafts where provider_message_id=p_provider_message_id)
     or exists(select 1 from public.messages where provider='resend' and provider_message_id=p_provider_message_id and
       (prospect_id is distinct from proposal_record.prospect_id or to_addresses is distinct from array[proposal_record.recipient_email] or subject is distinct from p_subject or body_text is distinct from p_body_text)) then
    return jsonb_build_object('finalized',false,'reason','provider_message_conflict');
  end if;
  if proposal_record.status='sent' and proposal_record.provider_message_id=p_provider_message_id then
    if not exists(select 1 from public.messages where provider='resend' and provider_message_id=p_provider_message_id) then
      return jsonb_build_object('finalized',false,'reason','message_history_missing');
    end if;
    return jsonb_build_object('finalized',true,'duplicate',true);
  end if;
  if proposal_record.status not in ('sending','reconcile_required') then
    return jsonb_build_object('finalized',false,'reason','proposal_not_finalizable');
  end if;

  if not exists(select 1 from public.messages where provider='resend' and provider_message_id=p_provider_message_id) then
  insert into public.messages(
    prospect_id,direction,message_type,provider,provider_message_id,
    from_address,to_addresses,subject,body_text,status,sent_at
  ) values (
    proposal_record.prospect_id,'outbound','proposal','resend',p_provider_message_id,
    p_from_address,array[proposal_record.recipient_email],p_subject,p_body_text,'sent',p_sent_at
  );
  end if;

  update public.proposals set
    status='sent',sent_at=p_sent_at,provider_message_id=p_provider_message_id,
    subject=p_subject,body_text=p_body_text,last_error=null,
    reconciliation_attempts=reconciliation_attempts+1
  where id=p_proposal_id;

  update public.deals set
    stage='proposal_sent',
    next_action='Follow up on the proposal',
    next_action_due_at=p_sent_at+interval '3 days',
    decision_date=proposal_record.expires_on,
    stage_source='office_proposal',
    stage_source_id=p_proposal_id::text,
    updated_at=now()
  where id=proposal_record.deal_id and outcome='open';

  insert into public.agent_log(agent_name,action,outcome,prospect_id,decision)
  values (
    'office','send_proposal','completed',proposal_record.prospect_id,
    jsonb_build_object(
      'proposal_id',p_proposal_id,
      'provider_message_id',p_provider_message_id,
      'actor',left(coalesce(p_actor,'office'),200)
    )
  );
  return jsonb_build_object('finalized',true);
end;
$function$
;
