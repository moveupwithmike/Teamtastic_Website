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
 if exists(select 1 from public.manual_apollo_enrichments where queued_at >= (date_trunc('day',now() at time zone 'America/New_York') at time zone 'America/New_York')) then raise exception 'One-contact daily budget reserved';end if;
 select decrypted_secret into url from vault.decrypted_secrets where name='phase3_apollo_enrichment_function_url' limit 1;
 select decrypted_secret into secret from vault.decrypted_secrets where name='phase3_apollo_enrichment_webhook_secret' limit 1;
 if url is null or secret is null or url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/process-apollo-enrichment$' then raise exception 'Approved worker configuration missing';end if;
 url:=regexp_replace(url,'/process-apollo-enrichment$','/enrich-approved-apollo-contact');
 update public.manual_apollo_enrichments set status='queued',run_receipt_id=p_receipt_id,queued_at=now() where id=r.id;
 select net.http_post(url:=url,headers:=jsonb_build_object('Content-Type','application/json','x-webhook-secret',secret),body:=jsonb_build_object('request_id',r.id,'receipt_id',p_receipt_id),timeout_milliseconds:=30000) into request_id;
 return jsonb_build_object('queued',true,'id',r.id,'request_id',request_id,'max_credits',1,'send_enabled',false);
end;$function$;
