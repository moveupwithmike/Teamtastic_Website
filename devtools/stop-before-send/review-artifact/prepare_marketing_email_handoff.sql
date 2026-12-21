-- LOCAL REVIEW CANDIDATE ONLY; not in automatic migrations, not applied to hosted DB.
-- Final cold-outreach gate. This is a one-time handoff authorization, not provider
-- acceptance/delivery, and cannot make a database transaction atomic with HTTP.
create function public.prepare_marketing_email_handoff(p_attempt_id uuid,p_message jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.marketing_email_attempts%rowtype; d public.outreach_drafts%rowtype;
 p public.prospects%rowtype; c public.system_config%rowtype;
begin
 select * into a from public.marketing_email_attempts where id=p_attempt_id for update;
 if a.id is null or a.kind<>'prospecting' or a.status<>'pending' then
   return jsonb_build_object('allowed',false,'no_handoff',false,'reason','attempt_not_pending'); end if;
 if p_message is null or (a.message-'start_followups') is distinct from p_message then
   return jsonb_build_object('allowed',false,'no_handoff',true,'reason','message_snapshot_changed'); end if;
 select * into c from public.system_config where id=true;
 if c.id is null or c.master_enabled is distinct from true or c.prospecting_enabled is distinct from true
   or c.outbound_mode is distinct from 'review' or c.outbound_auto_paused is distinct from false then
   return jsonb_build_object('allowed',false,'no_handoff',true,'reason','outreach_controls_off'); end if;
 select * into d from public.outreach_drafts where id=a.source_id;
 select * into p from public.prospects where id=a.prospect_id;
 if d.id is null or p.id is null or d.prospect_id is distinct from p.id
   or d.status is distinct from 'sending' or d.approved_at is null or nullif(btrim(d.approved_by),'') is null
   or d.subject is distinct from p_message->>'subject' or d.body_text is distinct from p_message->>'text'
   or lower(btrim(p.email)) is distinct from lower(btrim(p_message->>'to'))
   or d.campaign_id is distinct from c.active_sales_campaign_id then
   return jsonb_build_object('allowed',false,'no_handoff',true,'reason','outreach_identity_or_approval_changed'); end if;
 if not exists(select 1 from public.production_record_classification_status
   where record_type='prospect' and record_id=p.id and classification='production') then
   return jsonb_build_object('allowed',false,'no_handoff',true,'reason','prospect_classification_changed'); end if;
 if exists(select 1 from public.suppression_list where email_normalized=lower(btrim(p_message->>'to'))) then
   return jsonb_build_object('allowed',false,'no_handoff',true,'reason','suppressed'); end if;
 if exists(select 1 from public.messages where prospect_id=p.id and direction='inbound') then
   return jsonb_build_object('allowed',false,'no_handoff',true,'reason','inbound_reply_received'); end if;
 if p.status in ('replied','interested','not_interested','converted','suppressed','disqualified','booked','client','unsubscribed','do_not_contact') then
   return jsonb_build_object('allowed',false,'no_handoff',true,'reason','prospect_stopped'); end if;
 if d.sequence_enrollment_id is not null and not exists(select 1 from public.sequence_enrollments
   where id=d.sequence_enrollment_id and prospect_id=p.id and status='active'
     and current_step=d.sequence_step-1 and next_action_at<=now()) then
   return jsonb_build_object('allowed',false,'no_handoff',true,'reason','sequence_stopped_or_not_due'); end if;
 -- Atomic one-time authorization. A crash/lost response after this point is held
 -- as uncertain. Only an authoritative receipt may later be finalized; never resend.
 update public.marketing_email_attempts set status='uncertain',last_error='provider_handoff_authorized; do not retry',updated_at=now() where id=a.id;
 return jsonb_build_object('allowed',true,'reason','handoff_authorized');
end;
$$;
revoke all on function public.prepare_marketing_email_handoff(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.prepare_marketing_email_handoff(uuid,jsonb) to service_role;
