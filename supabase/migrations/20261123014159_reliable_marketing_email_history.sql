-- Website marketing only. No switches, provider calls, Stripe, Game or Host changes.
create table public.marketing_email_attempts (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  kind text not null check (kind in ('prospecting','nurture')),
  source_id uuid not null,
  step_type text,
  prospect_id uuid references public.prospects(id),
  message jsonb not null,
  status text not null default 'pending' check (status in ('pending','blocked','uncertain','accepted','recorded')),
  provider_message_id text unique,
  accepted_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('accepted','recorded') or (provider_message_id is not null and accepted_at is not null))
);
alter table public.marketing_email_attempts enable row level security;
create policy marketing_email_backend_only on public.marketing_email_attempts to service_role using (true) with check (true);
revoke all on public.marketing_email_attempts from public,anon,authenticated;
grant select,insert,update on public.marketing_email_attempts to service_role;
create index marketing_email_attempts_recovery on public.marketing_email_attempts(kind,created_at) where status='accepted';

create function public.begin_marketing_email_attempt(
  p_key text,p_kind text,p_source_id uuid,p_step_type text,p_message jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.marketing_email_attempts%rowtype; d public.outreach_drafts%rowtype;
  l public.leads%rowtype; p uuid;
begin
  if nullif(btrim(p_message->>'from'),'') is null or nullif(btrim(p_message->>'to'),'') is null
     or nullif(btrim(p_message->>'subject'),'') is null then raise exception 'Email snapshot required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('marketing-email:'||p_key,0));
  select * into a from public.marketing_email_attempts where idempotency_key=p_key for update;
  if a.id is not null and a.status<>'blocked' then
    return jsonb_build_object('allowed',false,'attempt_id',a.id,'status',a.status);
  end if;
  if p_kind='prospecting' then
    select * into d from public.outreach_drafts where id=p_source_id for update;
    if d.id is null or d.status<>'sending' or p_key<>'approved-outreach/'||d.id
      or d.subject is distinct from p_message->>'subject' or d.body_text is distinct from p_message->>'text'
      or not exists(select 1 from public.prospects where id=d.prospect_id and lower(email)=lower(p_message->>'to')) then
      raise exception 'Claimed outreach snapshot mismatch';
    end if;
    if d.sequence_enrollment_id is not null and not exists(select 1 from public.sequence_enrollments where id=d.sequence_enrollment_id and prospect_id=d.prospect_id and status='active' and current_step=d.sequence_step-1 and next_action_at<=now()) then
      raise exception 'Follow-up is stopped, out of order or not due';
    end if;
    p:=d.prospect_id;
    p_message:=p_message||jsonb_build_object('start_followups',(select sequence_followups_enabled from public.system_config where id=true));
  elsif p_kind='nurture' then
    select * into l from public.leads where id=p_source_id for update;
    if l.id is null or p_step_type not in ('nurture_day1','nurture_day3','nurture_day7','family_nurture_day2','family_nurture_day5','family_nurture_day10')
      or p_key<>'nurture/'||l.id||'/'||p_step_type or lower(l.email) is distinct from lower(p_message->>'to') then
      raise exception 'Nurture snapshot mismatch';
    end if;
    if exists(select 1 from public.notification_deliveries where lead_id=l.id and notification_type=p_step_type and status='sent') then
      return jsonb_build_object('allowed',false,'status','already_sent');
    end if;
    p:=l.prospect_id;
  else raise exception 'Unsupported email kind'; end if;
  if a.id is null then
    insert into public.marketing_email_attempts(idempotency_key,kind,source_id,step_type,prospect_id,message)
    values(p_key,p_kind,p_source_id,p_step_type,p,p_message) returning * into a;
  else
    if a.kind<>p_kind or a.source_id<>p_source_id or a.step_type is distinct from p_step_type then raise exception 'Attempt identity mismatch'; end if;
    update public.marketing_email_attempts set status='pending',message=p_message,last_error=null,updated_at=now() where id=a.id;
  end if;
  -- A durable task exists before any network call, including a worker crash or timeout.
  insert into public.tasks(prospect_id,title,description,priority,source,fingerprint,due_at)
  values(p,'Check marketing email delivery','Attempt '||a.id||'. Do not resend. Check provider receipt and repair history only.','high','marketing_email_reconciliation','marketing-email:'||a.id,now()+interval '15 minutes')
  on conflict (fingerprint) where fingerprint is not null do update set status='open',description=excluded.description,due_at=excluded.due_at,updated_at=now();
  return jsonb_build_object('allowed',true,'attempt_id',a.id,'status','pending');
end; $$;

create function public.settle_marketing_email_attempt(p_attempt_id uuid,p_provider_message_id text,p_accepted_at timestamptz,p_reserved boolean,p_error text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.marketing_email_attempts%rowtype; s text;
begin
  select * into a from public.marketing_email_attempts where id=p_attempt_id for update;
  if a.id is null then raise exception 'Attempt missing'; end if;
  if a.status in ('accepted','recorded') then
    if a.provider_message_id is distinct from p_provider_message_id then raise exception 'Receipt mismatch'; end if;
    return jsonb_build_object('status',a.status);
  end if;
  if nullif(btrim(p_provider_message_id),'') is not null then
    if p_accepted_at is null then raise exception 'Acceptance time required'; end if;
    s:='accepted';
  elsif not p_reserved then s:='blocked'; else s:='uncertain'; end if;
  update public.marketing_email_attempts set status=s,provider_message_id=p_provider_message_id,accepted_at=p_accepted_at,last_error=left(p_error,2000),updated_at=now() where id=a.id;
  if s='blocked' then
    update public.tasks set status='completed',updated_at=now() where source='marketing_email_reconciliation' and fingerprint='marketing-email:'||a.id;
    if a.kind='prospecting' then update public.outreach_drafts set status='approved',send_error=p_error where id=a.source_id and status='sending'; end if;
  end if;
  return jsonb_build_object('status',s);
end; $$;

create function public.finalize_marketing_email_attempt(p_attempt_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.marketing_email_attempts%rowtype; d public.outreach_drafts%rowtype;
  e public.sequence_enrollments%rowtype; seq uuid; delay integer; followups boolean;
  enrollment uuid; stop_reason text;
begin
  select * into a from public.marketing_email_attempts where id=p_attempt_id for update;
  if a.id is null or a.status not in ('accepted','recorded') then raise exception 'Accepted receipt required'; end if;
  if a.status='recorded' then return jsonb_build_object('finalized',true,'duplicate',true); end if;
  perform pg_advisory_xact_lock(hashtextextended('resend-receipt:'||a.provider_message_id,0));
  if exists(select 1 from public.messages where provider='resend' and provider_message_id=a.provider_message_id)
    or exists(select 1 from public.proposals where provider_message_id=a.provider_message_id)
    or exists(select 1 from public.sales_response_drafts where provider_message_id=a.provider_message_id) then
    raise exception 'Provider receipt already belongs to another message';
  end if;
  if a.kind='prospecting' then
    select * into d from public.outreach_drafts where id=a.source_id for update;
    if d.id is null or d.subject is distinct from a.message->>'subject' or d.body_text is distinct from a.message->>'text'
      or d.prospect_id is distinct from a.prospect_id or d.status not in ('sending','failed') then raise exception 'Outreach changed after claim'; end if;
    enrollment:=d.sequence_enrollment_id;
    followups:=coalesce((a.message->>'start_followups')::boolean,false);
    if enrollment is null and followups then
      select id into seq from public.sequences where name='cold-outreach-followups-v1';
      if seq is not null then
        insert into public.sequence_enrollments(sequence_id,prospect_id,status,current_step)
        values(seq,a.prospect_id,'active',0) on conflict(sequence_id,prospect_id) do nothing;
        select id into enrollment from public.sequence_enrollments where sequence_id=seq and prospect_id=a.prospect_id;
      end if;
    end if;
    if enrollment is not null then
      select * into e from public.sequence_enrollments where id=enrollment for update;
      if e.prospect_id is distinct from a.prospect_id then raise exception 'Enrollment recipient mismatch'; end if;
      if e.status='active' then
        if exists(select 1 from public.suppression_list where email_normalized=lower(a.message->>'to')) then stop_reason:='suppressed';
        elsif exists(select 1 from public.messages where prospect_id=a.prospect_id and direction='inbound') then stop_reason:='reply';
        elsif exists(select 1 from public.prospects where id=a.prospect_id and status in ('converted','suppressed','not_interested','disqualified','booked','client','replied','unsubscribed','do_not_contact'))
          or exists(select 1 from public.bookings where prospect_id=a.prospect_id and (status in ('confirmed','completed') or (status in ('hold','held') and hold_expires_at>now()))) then stop_reason:='reply'; end if;
        if stop_reason is not null then
          update public.sequence_enrollments set status=case when stop_reason='suppressed' then 'stopped_suppressed' else 'stopped_reply' end,stopped_reason=stop_reason,next_action_at=null where id=e.id;
        elsif e.current_step=coalesce(d.sequence_step,1)-1 then
          select delay_minutes into delay from public.sequence_steps where sequence_id=e.sequence_id and step_number=coalesce(d.sequence_step,1)+1 and status='approved';
          update public.sequence_enrollments set current_step=coalesce(d.sequence_step,1),
            status=case when delay is not null then 'active'
              when coalesce(d.sequence_step,1)=1 or exists(select 1 from public.sequence_steps where sequence_id=e.sequence_id and step_number>coalesce(d.sequence_step,1)) then 'stopped_missing_step' else 'completed' end,
            stopped_reason=case when delay is null and (coalesce(d.sequence_step,1)=1 or exists(select 1 from public.sequence_steps where sequence_id=e.sequence_id and step_number>coalesce(d.sequence_step,1))) then 'sequence_step_missing' else null end,
            next_action_at=case when delay is not null then a.accepted_at+make_interval(mins=>delay) else null end where id=e.id;
        elsif d.sequence_step is not null then raise exception 'Sequence step changed after approval'; end if;
      end if;
    end if;
    if (followups and enrollment is null) or exists(select 1 from public.sequence_enrollments where id=enrollment and status='stopped_missing_step') then
      insert into public.tasks(prospect_id,title,description,priority,source,fingerprint)
      values(a.prospect_id,'Review missing follow-up setup','The email was accepted. Add or approve the missing sequence step before scheduling more follow-ups.','high','marketing_sequence_setup','marketing-sequence:'||a.id)
      on conflict(fingerprint) where fingerprint is not null do nothing;
    end if;
    update public.outreach_drafts set status='sent',sent_at=a.accepted_at,provider_message_id=a.provider_message_id,send_error=null,sequence_enrollment_id=enrollment where id=d.id;
    update public.prospects set last_outbound_at=greatest(last_outbound_at,a.accepted_at),status=case when status in ('new','researching','qualified') then 'contacted' else status end where id=a.prospect_id;
  else
    if exists(select 1 from public.notification_deliveries where lead_id=a.source_id and notification_type=a.step_type and status='sent' and provider_message_id is distinct from a.provider_message_id) then raise exception 'Nurture step already has another receipt'; end if;
    insert into public.notification_deliveries(lead_id,notification_type,status,provider_message_id,attempts,last_error)
    values(a.source_id,a.step_type,'sent',a.provider_message_id,1,null)
    on conflict(lead_id,notification_type) do update set status='sent',provider_message_id=excluded.provider_message_id,attempts=public.notification_deliveries.attempts+1,last_error=null,updated_at=now();
  end if;
  insert into public.messages(prospect_id,sequence_enrollment_id,direction,message_type,provider,provider_message_id,from_address,to_addresses,subject,body_text,body_html,status,sent_at)
  values(a.prospect_id,enrollment,'outbound',a.kind,'resend',a.provider_message_id,a.message->>'from',array[a.message->>'to'],a.message->>'subject',a.message->>'text',a.message->>'html','sent',a.accepted_at);
  update public.marketing_email_attempts set status='recorded',last_error=null,updated_at=now() where id=a.id;
  update public.tasks set status='completed',updated_at=now() where source='marketing_email_reconciliation' and fingerprint='marketing-email:'||a.id and status in ('open','in_progress');
  insert into public.agent_log(agent_name,action,outcome,prospect_id,decision)
  values('marketing-email','finalize_history','completed',a.prospect_id,jsonb_build_object('attempt_id',a.id,'provider_message_id',a.provider_message_id));
  return jsonb_build_object('finalized',true);
end; $$;

revoke all on function public.begin_marketing_email_attempt(text,text,uuid,text,jsonb),public.settle_marketing_email_attempt(uuid,text,timestamptz,boolean,text),public.finalize_marketing_email_attempt(uuid) from public,anon,authenticated;
grant execute on function public.begin_marketing_email_attempt(text,text,uuid,text,jsonb),public.settle_marketing_email_attempt(uuid,text,timestamptz,boolean,text),public.finalize_marketing_email_attempt(uuid) to service_role;
