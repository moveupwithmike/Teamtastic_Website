begin;
-- LOCAL REVIEW FRAGMENT ONLY. Render with saved-schedule-package.mjs for an atomic package.
create table public.cold_outreach_schedule_state(
 enrollment_id uuid primary key references public.sequence_enrollments(id) on delete cascade,
 outcome text not null check(outcome in ('scheduled','hold','stopped','completed')),
 reason text not null, parent_receipt text, delivery_observed_at timestamptz,
 policy_version text, due_at timestamptz, updated_at timestamptz not null default now()
);
alter table public.cold_outreach_schedule_state enable row level security;
create policy cold_schedule_backend on public.cold_outreach_schedule_state to service_role using(true) with check(true);
revoke all on public.cold_outreach_schedule_state from public,anon,authenticated;
grant select,insert,update on public.cold_outreach_schedule_state to service_role;

create function public.refresh_cold_outreach_schedule(p_enrollment uuid,p_now timestamptz default clock_timestamp())
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.sequence_enrollments%rowtype; d public.outreach_drafts%rowtype;
 a public.marketing_email_attempts%rowtype; c public.cold_outreach_policy%rowtype;
 recipient_lock text; current_email text; anchor timestamptz; due timestamptz; n integer;
 outcome text:='hold'; why text; target_status text; original_status text; stop_reason text;
begin
 -- Lock the immutable parent snapshot before the enrollment row, matching stop writers.
 select coalesce((select lower(btrim(x.message->>'to')) from public.outreach_drafts d0
   join public.marketing_email_attempts x on x.source_id=d0.id and x.kind='prospecting' and x.status='recorded'
   where d0.sequence_enrollment_id=e0.id and coalesce(d0.sequence_step,1)=e0.current_step
   order by x.id limit 1),lower(btrim(p.email))) into recipient_lock
 from public.sequence_enrollments e0 join public.prospects p on p.id=e0.prospect_id where e0.id=p_enrollment;
 if recipient_lock is null then return jsonb_build_object('outcome','hold','reason','enrollment_or_identity_missing'); end if;
 perform pg_advisory_xact_lock(hashtextextended('marketing-recipient:'||recipient_lock,0));
 select * into e from public.sequence_enrollments where id=p_enrollment for update;
 if e.id is null then return jsonb_build_object('outcome','hold','reason','enrollment_missing'); end if;
 target_status:=e.status; original_status:=e.status; stop_reason:=e.stopped_reason;
 <<decision>> begin
  if e.status='completed' then outcome:='completed'; why:='already_completed'; exit decision; end if;
  if e.status is distinct from 'active' then outcome:='stopped'; why:='enrollment_inactive'; exit decision; end if;
  if p_now is null or not isfinite(p_now) then why:='clock_unavailable'; exit decision; end if;
  select lower(btrim(email)) into current_email from public.prospects where id=e.prospect_id;
  if current_email is distinct from recipient_lock then why:='recipient_identity_changed'; exit decision; end if;
  if exists(select 1 from public.suppression_list where email_normalized=current_email) then
   outcome:='stopped';why:='suppressed';target_status:='stopped_suppressed';stop_reason:=why;exit decision;end if;
  if exists(select 1 from public.messages where direction='inbound' and (prospect_id=e.prospect_id or lower(btrim(from_address))=current_email))
   or exists(select 1 from public.prospects where id=e.prospect_id and status in ('converted','suppressed','not_interested','disqualified','booked','client','replied','interested','unsubscribed','do_not_contact'))
   or exists(select 1 from public.bookings where prospect_id=e.prospect_id and (status in ('confirmed','completed') or (status in ('hold','held') and hold_expires_at>p_now))) then
   outcome:='stopped';why:='reply_or_conversion';target_status:='stopped_reply';stop_reason:=why;exit decision;end if;
  select public.cold_outreach_touch_count(e.prospect_id,current_email) into n;
  if n>=3 then outcome:='completed';why:='three_email_limit';target_status:='completed';stop_reason:=null;exit decision;end if;
  if e.current_step not in (1,2) or n<>e.current_step then why:='history_or_step_unverified';exit decision;end if;
  if not exists(select 1 from public.cold_outreach_history_reviews r where r.recipient=current_email and complete and verified_until>=p_now)
   then why:='history_review_unavailable';exit decision;end if;
  if exists(select 1 from public.marketing_email_attempts x where x.kind='prospecting'
   and (x.prospect_id=e.prospect_id or lower(btrim(x.message->>'to'))=current_email)
   and (x.status in ('pending','uncertain') or (x.status='blocked' and exists(select 1 from public.marketing_email_handoff_claims h where h.attempt_id=x.id and h.state='in_flight'))))
   then why:='unresolved_attempt';exit decision;end if;
  if exists(select 1 from public.messages m where m.direction='outbound'
    and (m.prospect_id=e.prospect_id or current_email=any(select lower(btrim(t)) from unnest(m.to_addresses)t))
    and (m.message_type is null or m.status in ('pending','failed','unknown')))
   then why:='history_ambiguous';exit decision;end if;
  if (select count(*) from public.outreach_drafts where sequence_enrollment_id=e.id and coalesce(sequence_step,1)=e.current_step and status='sent')<>1
   then why:='parent_lineage_unverified';exit decision;end if;
  select * into d from public.outreach_drafts where sequence_enrollment_id=e.id and coalesce(sequence_step,1)=e.current_step and status='sent';
  select * into a from public.marketing_email_attempts where source_id=d.id and kind='prospecting' and status='recorded' and provider_message_id=d.provider_message_id;
  if d.prospect_id is distinct from e.prospect_id or d.approved_at is null or nullif(btrim(d.approved_by),'') is null
   or a.id is null or a.prospect_id is distinct from e.prospect_id or lower(btrim(a.message->>'to')) is distinct from current_email
   or a.message->>'subject' is distinct from d.subject or a.message->>'text' is distinct from d.body_text
   then why:='parent_identity_or_approval_unverified';exit decision;end if;
  if not exists(select 1 from public.messages where prospect_id=e.prospect_id and direction='outbound' and message_type='prospecting'
   and provider='resend' and provider_message_id=a.provider_message_id and current_email=any(select lower(btrim(t)) from unnest(to_addresses)t)
   and subject=d.subject and body_text=d.body_text) then why:='parent_history_unverified';exit decision;end if;
  if exists(select 1 from public.email_delivery_evidence where provider_message_id=a.provider_message_id and evidence_stage in ('provider_bounced','provider_complained')) then
   outcome:='stopped';why:='delivery_stop';target_status:='stopped_suppressed';stop_reason:=why;exit decision;end if;
  if not exists(select 1 from public.sequence_steps where sequence_id=e.sequence_id and step_number=e.current_step+1 and status='approved')
   then outcome:='stopped';why:='sequence_step_missing';target_status:='stopped_missing_step';stop_reason:=why;exit decision;end if;
  select * into c from public.cold_outreach_policy where id;
  if c.id is null then why:='calendar_unavailable';exit decision;end if;
  select max(observed_at) into anchor from public.email_delivery_evidence where provider_message_id=a.provider_message_id
   and evidence_stage='provider_delivered' and evidence_source='resend_webhook';
  if anchor is null or anchor>p_now then why:='confirmed_delivery_unavailable';exit decision;end if;
  begin
   due:=public.cold_outreach_next_slot(anchor,case when e.current_step=1 then c.first_gap else c.final_gap end,p_now);
  exception when sqlstate '22023' then why:='calendar_unavailable';exit decision;end;
  outcome:='scheduled';why:='confirmed_delivery_business_calendar';
 end decision;
 update public.sequence_enrollments set next_action_at=due,status=target_status,stopped_reason=stop_reason
 where id=e.id and (next_action_at is distinct from due or status is distinct from target_status or stopped_reason is distinct from stop_reason);
 insert into public.cold_outreach_schedule_state(enrollment_id,outcome,reason,parent_receipt,delivery_observed_at,policy_version,due_at)
 values(e.id,outcome,why,a.provider_message_id,anchor,c.version,due)
 on conflict(enrollment_id) do update set outcome=excluded.outcome,reason=excluded.reason,parent_receipt=excluded.parent_receipt,
  delivery_observed_at=excluded.delivery_observed_at,policy_version=excluded.policy_version,due_at=excluded.due_at,updated_at=now()
 where (public.cold_outreach_schedule_state.outcome,public.cold_outreach_schedule_state.reason,public.cold_outreach_schedule_state.parent_receipt,
  public.cold_outreach_schedule_state.delivery_observed_at,public.cold_outreach_schedule_state.policy_version,public.cold_outreach_schedule_state.due_at)
 is distinct from (excluded.outcome,excluded.reason,excluded.parent_receipt,excluded.delivery_observed_at,excluded.policy_version,excluded.due_at);
 return jsonb_build_object('outcome',outcome,'reason',why,'due_at',due,'parent_receipt',a.provider_message_id,'previous_status',original_status);
end; $$;

-- A derived schedule error must not erase accepted history or signed delivery
-- evidence. Keep a hold and preserve the SQLSTATE; timeout/deadlock failures
-- still propagate for the established transaction retry/verification path.
create function public.try_refresh_cold_outreach_schedule(p_enrollment uuid,p_now timestamptz default clock_timestamp())
returns jsonb language plpgsql security invoker set search_path='' as $$
declare failure_code text;
begin
 return public.refresh_cold_outreach_schedule(p_enrollment,p_now);
exception when deadlock_detected then raise;
 when others then
  failure_code:=sqlstate;
  begin
   update public.sequence_enrollments set next_action_at=null where id=p_enrollment;
   insert into public.cold_outreach_schedule_state(enrollment_id,outcome,reason)
   values(p_enrollment,'hold','schedule_refresh_failed:'||failure_code)
   on conflict(enrollment_id) do update set outcome='hold',reason=excluded.reason,due_at=null,updated_at=now();
  exception when deadlock_detected then raise;
   when others then raise warning 'Cold schedule hold persistence failed (SQLSTATE %)',sqlstate;
  end;
  raise warning 'Cold schedule refresh held (SQLSTATE %)',failure_code;
  return jsonb_build_object('outcome','hold','reason','schedule_refresh_failed','sqlstate',failure_code);
end; $$;

-- Delivery evidence may arrive before or after finalization. Both paths use the
-- same recipient lock first, then enrollment row, avoiding a lost scheduling wakeup.
create function automation.lock_cold_schedule_delivery_writer()
returns trigger language plpgsql security invoker set search_path='' as $$
declare recipient text;
begin
 for recipient in select distinct lower(btrim(message->>'to')) from public.marketing_email_attempts
  where provider_message_id=new.provider_message_id and kind='prospecting' and nullif(btrim(message->>'to'),'') is not null order by 1 loop
  perform pg_advisory_xact_lock(hashtextextended('marketing-recipient:'||recipient,0));
 end loop;
 return new;
end; $$;
create function automation.refresh_cold_schedule_from_delivery()
returns trigger language plpgsql security invoker set search_path='' as $$
declare enrollment uuid;
begin
 for enrollment in select distinct sequence_enrollment_id from public.outreach_drafts
  where provider_message_id=new.provider_message_id and status='sent' and sequence_enrollment_id is not null order by 1 loop
  perform public.try_refresh_cold_outreach_schedule(enrollment,clock_timestamp());
 end loop;
 return new;
end; $$;
create trigger cold_schedule_delivery_lock before insert on public.email_delivery_evidence
 for each row execute function automation.lock_cold_schedule_delivery_writer();
create trigger cold_schedule_delivery_refresh after insert on public.email_delivery_evidence
 for each row execute function automation.refresh_cold_schedule_from_delivery();
revoke all on function public.try_refresh_cold_outreach_schedule(uuid,timestamptz),public.refresh_cold_outreach_schedule(uuid,timestamptz),automation.lock_cold_schedule_delivery_writer(),automation.refresh_cold_schedule_from_delivery() from public,anon,authenticated;
grant execute on function public.try_refresh_cold_outreach_schedule(uuid,timestamptz),public.refresh_cold_outreach_schedule(uuid,timestamptz),automation.lock_cold_schedule_delivery_writer(),automation.refresh_cold_schedule_from_delivery() to service_role;

create or replace function public.finalize_marketing_email_attempt(p_attempt_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.marketing_email_attempts%rowtype; d public.outreach_drafts%rowtype;
  e public.sequence_enrollments%rowtype; seq uuid; delay integer; followups boolean;
  enrollment uuid; stop_reason text;
begin
  perform pg_advisory_xact_lock(hashtextextended('marketing-recipient:'||lower(btrim(x.message->>'to')),0))
  from public.marketing_email_attempts x where x.id=p_attempt_id and x.kind='prospecting';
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
            next_action_at=null where id=e.id;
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
  if a.kind='prospecting' and enrollment is not null then
    perform public.try_refresh_cold_outreach_schedule(enrollment,clock_timestamp());
  end if;
  update public.tasks set status='completed',updated_at=now() where source='marketing_email_reconciliation' and fingerprint='marketing-email:'||a.id and status in ('open','in_progress');
  insert into public.agent_log(agent_name,action,outcome,prospect_id,decision)
  values('marketing-email','finalize_history','completed',a.prospect_id,jsonb_build_object('attempt_id',a.id,'provider_message_id',a.provider_message_id));
  return jsonb_build_object('finalized',true);
end; $$;
commit;
