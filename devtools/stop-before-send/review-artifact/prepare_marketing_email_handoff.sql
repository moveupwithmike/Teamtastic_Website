-- Atomic local review package. No hosted application authorized.
BEGIN;
-- LOCAL V2 REVIEW CANDIDATE ONLY; no hosted adapter, migration or activation.
create table public.marketing_email_handoff_claims(
 attempt_id uuid primary key references public.marketing_email_attempts(id),
 token uuid not null default gen_random_uuid(),state text not null default 'claimed' check(state in ('claimed','in_flight')),
 created_at timestamptz not null default now()
);
alter table public.marketing_email_handoff_claims enable row level security;
create policy handoff_backend_only on public.marketing_email_handoff_claims to service_role using(true) with check(true);
revoke all on public.marketing_email_handoff_claims from public,anon,authenticated;
grant select,insert,update on public.marketing_email_handoff_claims to service_role;

create function public.marketing_handoff_stop_reason(p_attempt_id uuid,p_message jsonb)
returns text language plpgsql security invoker set search_path='' as $$
declare a public.marketing_email_attempts%rowtype; d public.outreach_drafts%rowtype;
 p public.prospects%rowtype; c public.system_config%rowtype;
begin
 select * into a from public.marketing_email_attempts where id=p_attempt_id;
 if a.id is null or a.kind<>'prospecting' or a.status not in ('pending','uncertain') then
   return 'attempt_not_pending'; end if;
 if p_message is null or (a.message-'start_followups') is distinct from p_message then
   return 'message_snapshot_changed'; end if;
 select * into c from public.system_config where id=true;
 if c.id is null or c.master_enabled is distinct from true or c.prospecting_enabled is distinct from true
   or c.outbound_mode is distinct from 'review' or c.outbound_auto_paused is distinct from false then
   return 'outreach_controls_off'; end if;
 select * into d from public.outreach_drafts where id=a.source_id;
 select * into p from public.prospects where id=a.prospect_id;
 if d.id is null or p.id is null or d.prospect_id is distinct from p.id
   or d.status is distinct from 'sending' or d.approved_at is null or nullif(btrim(d.approved_by),'') is null
   or d.subject is distinct from p_message->>'subject' or d.body_text is distinct from p_message->>'text'
   or lower(btrim(p.email)) is distinct from lower(btrim(p_message->>'to'))
   or d.campaign_id is distinct from c.active_sales_campaign_id then
   return 'outreach_identity_or_approval_changed'; end if;
 if not exists(select 1 from public.production_record_classification_status
   where record_type='prospect' and record_id=p.id and classification='production') then
   return 'prospect_classification_changed'; end if;
 if exists(select 1 from public.suppression_list where email_normalized=lower(btrim(p_message->>'to'))) then
   return 'suppressed'; end if;
 if exists(select 1 from public.messages where prospect_id=p.id and direction='inbound') then
   return 'inbound_reply_received'; end if;
 if p.status in ('replied','interested','not_interested','converted','suppressed','disqualified','booked','client','unsubscribed','do_not_contact') then
   return 'prospect_stopped'; end if;
 if d.sequence_enrollment_id is not null and not exists(select 1 from public.sequence_enrollments
   where id=d.sequence_enrollment_id and prospect_id=p.id and status='active'
     and current_step=d.sequence_step-1 and next_action_at<=now()) then
   return 'sequence_stopped_or_not_due'; end if;
 return null;
end; $$;

create function public.prepare_marketing_email_handoff(p_attempt_id uuid,p_message jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.marketing_email_attempts%rowtype; why text; nonce uuid;
begin
 select * into a from public.marketing_email_attempts where id=p_attempt_id for update;
 if a.id is null or a.status<>'pending' or exists(select 1 from public.marketing_email_handoff_claims where attempt_id=a.id) then
   return jsonb_build_object('allowed',false,'no_handoff',false,'reason','attempt_not_pending'); end if;
 why:=public.marketing_handoff_stop_reason(p_attempt_id,p_message);
 if why is not null then return jsonb_build_object('allowed',false,'no_handoff',true,'reason',why); end if;
 insert into public.marketing_email_handoff_claims(attempt_id) values(a.id) returning token into nonce;
 update public.marketing_email_attempts set status='uncertain',last_error='handoff_prepared; do not retry',updated_at=now() where id=a.id;
 return jsonb_build_object('allowed',true,'reason','handoff_prepared','handoff_token',nonce);
end; $$;

-- Call ONLY within a dedicated transaction retained across the transport call.
-- A REST/RPC transaction that ends before HTTP is NOT a coordinated handoff.
create function public.lock_marketing_email_handoff(p_attempt_id uuid,p_token uuid,p_message jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare recipient text; h public.marketing_email_handoff_claims%rowtype; why text;
begin
 select lower(btrim(message->>'to')) into recipient from public.marketing_email_attempts where id=p_attempt_id;
 if recipient is null then return jsonb_build_object('allowed',false,'no_handoff',false,'reason','attempt_missing'); end if;
 perform pg_advisory_xact_lock(hashtextextended('marketing-recipient:'||recipient,0));
 select * into h from public.marketing_email_handoff_claims where attempt_id=p_attempt_id for update;
 if h.attempt_id is null or h.token is distinct from p_token or h.state<>'claimed' then
   return jsonb_build_object('allowed',false,'no_handoff',false,'reason','handoff_claim_unverified'); end if;
 perform 1 from public.marketing_email_attempts where id=p_attempt_id and status='uncertain' and last_error='handoff_prepared; do not retry' for update;
 if not found then return jsonb_build_object('allowed',false,'no_handoff',false,'reason','attempt_unverified'); end if;
 why:=public.marketing_handoff_stop_reason(p_attempt_id,p_message);
 if why is not null then return jsonb_build_object('allowed',false,'no_handoff',true,'reason',why); end if;
 update public.marketing_email_handoff_claims set state='in_flight' where attempt_id=p_attempt_id;
 update public.marketing_email_attempts set last_error='coordinated_handoff_in_flight; do not retry' where id=p_attempt_id;
 return jsonb_build_object('allowed',true,'backend_id',pg_backend_pid(),'transaction_id',txid_current()::text);
end; $$;

-- All supported stop writers participate BEFORE their business changes. Locks
-- cover canonical prospect and sender addresses in stable order. A waiting stop
-- is not called committed; after handoff starts, no recall promise is made.
create function automation.lock_marketing_stop_writer()
returns trigger language plpgsql security invoker set search_path='' as $$
declare addresses text[]; address text;
begin
 if tg_table_name='messages' then
   if new.direction<>'inbound' then return new; end if;
   addresses:=array[new.from_address,(select email_normalized from public.prospects where id=new.prospect_id)];
   if tg_op='UPDATE' then addresses:=addresses||array[old.from_address,(select email_normalized from public.prospects where id=old.prospect_id)]; end if;
 else
   addresses:=array[new.email];
   if tg_op='UPDATE' then addresses:=addresses||array[old.email]; end if;
 end if;
 for address in select distinct lower(btrim(x)) from unnest(addresses)x where nullif(btrim(x),'')is not null order by 1 loop
   perform pg_advisory_xact_lock(hashtextextended('marketing-recipient:'||address,0));
 end loop;
 return new;
end; $$;
create trigger messages_marketing_handoff_stop before insert or update of direction,prospect_id,from_address on public.messages for each row execute function automation.lock_marketing_stop_writer();
create trigger suppression_marketing_handoff_stop before insert or update of email on public.suppression_list for each row execute function automation.lock_marketing_stop_writer();
revoke all on function public.marketing_handoff_stop_reason(uuid,jsonb),public.prepare_marketing_email_handoff(uuid,jsonb),public.lock_marketing_email_handoff(uuid,uuid,jsonb),automation.lock_marketing_stop_writer() from public,anon,authenticated;
grant execute on function public.marketing_handoff_stop_reason(uuid,jsonb),public.prepare_marketing_email_handoff(uuid,jsonb),public.lock_marketing_email_handoff(uuid,uuid,jsonb),automation.lock_marketing_stop_writer() to service_role;

COMMIT;
