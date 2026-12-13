-- Website-only bounded manual batch. Defaults closed; no candidates or enablement seeded.
create table public.manual_apollo_batches (
 id uuid primary key default gen_random_uuid(),
 approved_by text not null check(approved_by=lower(trim(approved_by)) and length(approved_by)>3),
 purpose text not null check(length(trim(purpose)) between 20 and 1000),
 max_credits integer not null check(max_credits between 1 and 3),
 active boolean not null default false,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 check(expires_at>created_at and expires_at<=created_at+interval '24 hours')
);
create table public.manual_apollo_batch_contacts (
 batch_id uuid not null references public.manual_apollo_batches(id),
 candidate_id uuid not null unique references public.apollo_candidates(id),
 person_id text not null,
 candidate_updated_at timestamptz not null,
 sequence integer not null check(sequence between 1 and 3),
 verified_credits integer check(verified_credits between 0 and 1),
 billing_evidence text,
 primary key(batch_id,candidate_id),
 unique(batch_id,sequence),
 check(verified_credits is null or (billing_evidence is not null and length(trim(billing_evidence))>=20))
);
alter table public.manual_apollo_batches enable row level security;
alter table public.manual_apollo_batch_contacts enable row level security;
revoke all on public.manual_apollo_batches,public.manual_apollo_batch_contacts from public,anon,authenticated;
grant select,insert,update on public.manual_apollo_batches,public.manual_apollo_batch_contacts to service_role;

-- Called only while queueing, under the same global reservation lock.
-- Actual provider billing is attested separately from its unknown API billing field.
create function public.manual_apollo_batch_allows(p_request_id uuid,p_actor text)
returns boolean language plpgsql security invoker set search_path='' as $batch$
declare r public.manual_apollo_enrichments%rowtype;
 member public.manual_apollo_batch_contacts%rowtype;
 budget public.manual_apollo_batches%rowtype;
 reserved integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('manual-apollo-enrichment-budget',0));
 select * into r from public.manual_apollo_enrichments where id=p_request_id;
 select * into member from public.manual_apollo_batch_contacts where candidate_id=r.candidate_id;
 if member.candidate_id is null then return false;end if;
 select * into budget from public.manual_apollo_batches where id=member.batch_id for update;
 if budget.id is null or not budget.active or budget.expires_at<=now()
  or budget.approved_by is distinct from lower(trim(p_actor))
  or r.approved_by is distinct from budget.approved_by
  or r.status is distinct from 'approved' or r.queued_at is not null or r.attempted_at is not null
  or r.max_credits is distinct from 1 or r.credit_cost is distinct from 1
  or member.person_id is distinct from r.person_id
  or member.candidate_updated_at is distinct from r.candidate_updated_at
  or member.verified_credits is not null then return false;end if;
 -- Contiguous, explicitly enumerated, no hidden fourth member; no substitution.
 if (select count(*) from public.manual_apollo_batch_contacts where batch_id=budget.id)<>budget.max_credits
  or (select count(*) from public.manual_apollo_batch_contacts where batch_id=budget.id and sequence<=budget.max_credits)<>budget.max_credits
  then return false;end if;
 -- Earlier contacts must have settled results plus independent account billing proof.
 if exists(
  select 1 from public.manual_apollo_batch_contacts c
  left join public.manual_apollo_enrichments previous on previous.candidate_id=c.candidate_id
  where c.batch_id=budget.id and c.sequence<member.sequence
   and (c.verified_credits is null or previous.id is null
    or previous.status not in('completed','no_match') or previous.attempted_at is null
    or previous.person_id is distinct from c.person_id
    or previous.candidate_updated_at is distinct from c.candidate_updated_at
    or previous.approved_by is distinct from budget.approved_by
    or previous.max_credits is distinct from 1 or previous.credit_cost is distinct from 1)
 ) then return false;end if;
 -- Reserve full quoted credits, including earlier attempts, even a zero-credit/no-match outcome.
 select coalesce(sum(previous.max_credits),0) into reserved
 from public.manual_apollo_batch_contacts c
 join public.manual_apollo_enrichments previous on previous.candidate_id=c.candidate_id
 where c.batch_id=budget.id and previous.queued_at is not null;
 return reserved+1<=budget.max_credits;
end;$batch$;
revoke all on function public.manual_apollo_batch_allows(uuid,text) from public,anon,authenticated;
grant execute on function public.manual_apollo_batch_allows(uuid,text) to service_role;

-- All existing approval, policy, receipt, replay and worker guards remain intact.
CREATE OR REPLACE FUNCTION public.queue_manual_apollo_enrichment(p_request_id uuid, p_expected_updated_at timestamp with time zone, p_receipt_id uuid, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.system_config%rowtype;r public.manual_apollo_enrichments%rowtype;url text;secret text;request_id bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended('manual-apollo-enrichment-budget',0));
 select * into cfg from public.system_config where id=true;
 select * into r from public.manual_apollo_enrichments where id=p_request_id for update;
 if r.id is null or r.status<>'approved' or r.approved_by<>lower(trim(p_actor)) or r.updated_at is distinct from p_expected_updated_at or r.expires_at<=now() then raise exception 'Unchanged unexpired owner approval required';end if;
 if not coalesce(cfg.master_enabled,false) or not cfg.manual_apollo_enrichment_enabled or cfg.phase3_enrichment_enabled or cfg.prospecting_enabled or cfg.outbound_mode is distinct from 'off'
  or cfg.manual_apollo_enrichment_credit_cost is distinct from r.credit_cost or cfg.manual_apollo_enrichment_rate_verified_at is distinct from r.rate_verified_at
  or r.rate_verified_at<now()-interval '1 day' or r.rate_verified_at>now() then raise exception 'Manual enrichment disabled or quoted rate changed';end if;
 if not exists(select 1 from public.eddie_action_receipts where id=p_receipt_id and actor_email=r.approved_by and action_type='run_approved_apollo_enrichment' and status='started') then raise exception 'Separate run confirmation required';end if;
 if not exists(select 1 from public.apollo_candidates where id=r.candidate_id and updated_at=r.candidate_updated_at and apollo_person_id=r.person_id and status in('discovered','selected')) then raise exception 'Candidate changed';end if;
 if exists(select 1 from public.manual_apollo_batch_contacts where candidate_id=r.candidate_id) then
  if not public.manual_apollo_batch_allows(r.id,p_actor) then raise exception 'Explicit batch allowance closed, exhausted, changed or awaiting verified prior billing';end if;
 elsif exists(select 1 from public.manual_apollo_enrichments where queued_at >= (date_trunc('day',now() at time zone 'America/New_York') at time zone 'America/New_York')) then
  raise exception 'One-contact daily budget reserved';
 end if;
 select decrypted_secret into url from vault.decrypted_secrets where name='phase3_apollo_enrichment_function_url' limit 1;
 select decrypted_secret into secret from vault.decrypted_secrets where name='phase3_apollo_enrichment_webhook_secret' limit 1;
 if url is null or secret is null or url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/process-apollo-enrichment$' then raise exception 'Approved worker configuration missing';end if;
 url:=regexp_replace(url,'/process-apollo-enrichment$','/enrich-approved-apollo-contact');
 update public.manual_apollo_enrichments set status='queued',run_receipt_id=p_receipt_id,queued_at=now() where id=r.id;
 select net.http_post(url:=url,headers:=jsonb_build_object('Content-Type','application/json','x-webhook-secret',secret),body:=jsonb_build_object('request_id',r.id,'receipt_id',p_receipt_id),timeout_milliseconds:=30000) into request_id;
 return jsonb_build_object('queued',true,'id',r.id,'request_id',request_id,'max_credits',1,'send_enabled',false);
end;$function$;
