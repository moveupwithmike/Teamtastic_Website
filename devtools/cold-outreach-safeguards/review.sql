-- LOCAL REVIEW ONLY. Not an automatic migration. Requires the accepted handoff package.
-- No defaults enable a calendar or certify history. Future hosted mapping needs separate review.
begin;
create table public.cold_outreach_policy (
 id boolean primary key check(id), version text not null check(length(btrim(version))>0),
 timezone text not null, starts_at time not null, ends_at time not null check(ends_at>starts_at),
 coverage_start date not null, coverage_end date not null check(coverage_end>=coverage_start),
 holidays date[] not null, first_gap integer not null check(first_gap between 1 and 30),
 final_gap integer not null check(final_gap between 1 and 30)
);
create table public.cold_outreach_history_reviews (
 recipient text primary key check(recipient=lower(btrim(recipient)) and recipient like '%@%'),
 complete boolean not null, verified_until timestamptz not null, source_reference text not null check(length(btrim(source_reference))>0)
);
alter table public.cold_outreach_policy enable row level security;
alter table public.cold_outreach_history_reviews enable row level security;
create policy cold_policy_backend on public.cold_outreach_policy to service_role using(true) with check(true);
create policy cold_review_backend on public.cold_outreach_history_reviews to service_role using(true) with check(true);
revoke all on public.cold_outreach_policy,public.cold_outreach_history_reviews from public,anon,authenticated;
grant select,insert,update on public.cold_outreach_policy,public.cold_outreach_history_reviews to service_role;

-- Local dates, not multiples of 24 hours. The parent's local time is retained,
-- then clamped forward into the allowed window. Closed end; no catch-up bursts.
create function public.cold_outreach_next_slot(p_anchor timestamptz,p_days integer,p_not_before timestamptz)
returns timestamptz language plpgsql security invoker set search_path='' as $$
declare c public.cold_outreach_policy%rowtype; d date; remaining integer; candidate timestamptz; wall time;
begin
 select * into c from public.cold_outreach_policy where id;
 if c.id is null or p_anchor is null or p_not_before is null or not isfinite(p_anchor) or not isfinite(p_not_before)
   or p_days is null or p_days not between 0 and 30 or not exists(select 1 from pg_timezone_names where name=c.timezone)
   or c.holidays is null or array_position(c.holidays,null) is not null then
   raise exception 'Calendar policy or anchor unavailable' using errcode='22023'; end if;
 d:=(p_anchor at time zone c.timezone)::date; wall:=(p_anchor at time zone c.timezone)::time; remaining:=p_days;
 if d<c.coverage_start or d>c.coverage_end then raise exception 'Calendar coverage incomplete' using errcode='22023'; end if;
 while remaining>0 loop
   d:=d+1;
   if d>c.coverage_end then raise exception 'Calendar coverage incomplete' using errcode='22023'; end if;
   if extract(isodow from d)<6 and not(d=any(c.holidays)) then remaining:=remaining-1; end if;
 end loop;
 candidate:=(d+greatest(wall,c.starts_at)) at time zone c.timezone;
 candidate:=greatest(candidate,p_not_before);
 d:=(candidate at time zone c.timezone)::date;
 loop
   if d<c.coverage_start or d>c.coverage_end then raise exception 'Calendar coverage incomplete' using errcode='22023'; end if;
   if extract(isodow from d)<6 and not(d=any(c.holidays)) then
     candidate:=greatest(candidate,(d+c.starts_at) at time zone c.timezone);
     if (candidate at time zone c.timezone)::date=d and (candidate at time zone c.timezone)::time<c.ends_at then return candidate; end if;
   end if;
   d:=d+1; candidate:=(d+c.starts_at) at time zone c.timezone;
 end loop;
end; $$;

-- Shared read-only count for eligibility and saved schedule reconciliation.
create function public.cold_outreach_touch_count(p_prospect uuid,p_recipient text,p_exclude_attempt uuid default null,p_exclude_source uuid default null)
returns integer language sql security invoker set search_path='' as $$
 with touches as (
   select 'resend:'||x.provider_message_id k from public.marketing_email_attempts x
   where x.id is distinct from p_exclude_attempt and x.kind='prospecting' and x.status in ('accepted','recorded')
    and (x.prospect_id=p_prospect or lower(btrim(x.message->>'to'))=lower(btrim(p_recipient)))
   union
   select coalesce(m.provider,'unknown')||':'||coalesce(m.provider_message_id,'legacy-message:'||m.id) from public.messages m
   where m.direction='outbound' and m.message_type='prospecting'
    and (m.prospect_id=p_prospect or lower(btrim(p_recipient))=any(select lower(btrim(t)) from unnest(m.to_addresses)t))
   union
   select 'resend:'||coalesce(x.provider_message_id,'legacy-draft:'||x.id) from public.outreach_drafts x
   join public.prospects p on p.id=x.prospect_id where x.id is distinct from p_exclude_source and x.status='sent'
    and (x.prospect_id=p_prospect or lower(btrim(p.email))=lower(btrim(p_recipient)))
 ) select count(*)::integer from touches;
$$;
revoke all on function public.cold_outreach_touch_count(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.cold_outreach_touch_count(uuid,text,uuid,uuid) to service_role;

-- Called under the SAME recipient lock retained through fake transport/receipt.
-- Count durable provider attempts once; messages/drafts without that receipt still count.
-- Uncertain or legacy evidence never creates a fresh allowance.
create function public.cold_outreach_reason(p_attempt uuid,p_now timestamptz)
returns text language plpgsql security invoker set search_path='' as $$
declare a public.marketing_email_attempts%rowtype; d public.outreach_drafts%rowtype;
 v_recipient text; n integer; parent text; anchor timestamptz; due timestamptz;
 c public.cold_outreach_policy%rowtype;
begin
 select * into a from public.marketing_email_attempts where id=p_attempt;
 v_recipient:=lower(btrim(a.message->>'to'));
 if a.id is null or a.kind is distinct from 'prospecting' or v_recipient is null or p_now is null then return 'cold_identity_unverified'; end if;
 select * into d from public.outreach_drafts where id=a.source_id;
 if d.id is null or d.prospect_id is distinct from a.prospect_id then return 'cold_identity_unverified'; end if;
 if not exists(select 1 from public.cold_outreach_history_reviews r where r.recipient=v_recipient and complete and verified_until>=p_now)
 then return 'cold_history_unverified'; end if;
 select * into c from public.cold_outreach_policy where id;
 if c.id is null then return 'cold_calendar_unavailable'; end if;
 -- Include duplicate prospect records sharing this mailbox, and old attempts for this identity.
 if exists(select 1 from public.marketing_email_attempts x where x.id<>a.id and x.kind='prospecting'
   and (x.prospect_id=a.prospect_id or lower(btrim(x.message->>'to'))=v_recipient)
   and (x.status in ('pending','uncertain') or (x.status='blocked' and exists(select 1 from public.marketing_email_handoff_claims h where h.attempt_id=x.id and h.state='in_flight'))))
 then return 'cold_unresolved_attempt'; end if;
 if exists(select 1 from public.messages m where m.direction='outbound'
   and (m.prospect_id=a.prospect_id or v_recipient=any(select lower(btrim(t)) from unnest(m.to_addresses)t))
   and (m.message_type is null or m.status in ('pending','failed','unknown')))
 then return 'cold_history_ambiguous'; end if;
 select public.cold_outreach_touch_count(a.prospect_id,v_recipient,a.id,a.source_id) into n;
 if n>=3 then return 'cold_three_email_limit'; end if;
 if coalesce(d.sequence_step,1)<>n+1 then return 'cold_cross_campaign_reentry_or_lineage'; end if;
 if n>0 then
   -- Require the exact previous step in this enrollment, with a unique authoritative
   -- receipt and signed-webhook evidence. API acceptance is insufficient.
   select x.provider_message_id into parent from public.outreach_drafts x
   where x.prospect_id=a.prospect_id and x.sequence_enrollment_id=d.sequence_enrollment_id
    and coalesce(x.sequence_step,1)=d.sequence_step-1 and x.status='sent';
   if parent is null or (select count(*) from public.outreach_drafts x where x.prospect_id=a.prospect_id
      and x.sequence_enrollment_id=d.sequence_enrollment_id and coalesce(x.sequence_step,1)=d.sequence_step-1 and x.status='sent')<>1
   then return 'cold_parent_lineage_unverified'; end if;
   if exists(select 1 from public.email_delivery_evidence where provider_message_id=parent and evidence_stage in ('provider_bounced','provider_complained'))
   then return 'cold_delivery_stop'; end if;
   select max(observed_at) into anchor from public.email_delivery_evidence
    where provider_message_id=parent and evidence_stage='provider_delivered' and evidence_source='resend_webhook';
   if anchor is null or anchor>p_now then return 'cold_delivery_unverified'; end if;
   due:=public.cold_outreach_next_slot(anchor,case when n=1 then c.first_gap else c.final_gap end,p_now);
 else due:=public.cold_outreach_next_slot(p_now,0,p_now); end if;
 if due>p_now then return 'cold_not_business_day_due'; end if;
 return null;
exception when sqlstate '22023' then return 'cold_calendar_unavailable';
end; $$;

-- Preserve all accepted stop/approval/identity checks, inserting the new gate in
-- both preparation and final locked authorization without changing transport.
alter function public.marketing_handoff_stop_reason(uuid,jsonb) rename to marketing_handoff_stop_reason_before_cadence;
create function public.marketing_handoff_stop_reason(p_attempt_id uuid,p_message jsonb)
returns text language plpgsql security invoker set search_path='' as $$
declare why text;
begin
 why:=public.marketing_handoff_stop_reason_before_cadence(p_attempt_id,p_message);
 if why is not null then return why; end if;
 return public.cold_outreach_reason(p_attempt_id,clock_timestamp());
end; $$;
revoke all on function public.cold_outreach_next_slot(timestamptz,integer,timestamptz),public.cold_outreach_reason(uuid,timestamptz),public.marketing_handoff_stop_reason(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cold_outreach_next_slot(timestamptz,integer,timestamptz),public.cold_outreach_reason(uuid,timestamptz),public.marketing_handoff_stop_reason(uuid,jsonb) to service_role;
commit;
