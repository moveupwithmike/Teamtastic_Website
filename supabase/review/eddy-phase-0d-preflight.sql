-- Pre/post release assertion for a separately authorized operator. No writes,
-- customer details, provider calls or invocation of any application routine.
-- Use psql -X -v ON_ERROR_STOP=1 in a READ ONLY transaction.
do $gate$
declare
  failed text;
begin
  if exists (select from pg_roles where rolname in ('eddy_handoff_login','eddy_handoff_executor'))
    then raise exception 'Restricted login is outside this release'; end if;
  if not exists (
    select from public.system_config where id and outbound_mode='off'
      and not prospecting_enabled and not nurture_enabled and not sequence_followups_enabled
      and not warm_relationship_signals_enabled and not phase3_drafting_enabled
      and not phase4_email_enabled and not organic_drafting_enabled and not proposal_email_enabled
  ) then raise exception 'Eddy outreach configuration requires review'; end if;

  with expected(namespace,name) as (
    select 'public',unnest(array[
      'advance_campaign_research',
      'apply_post_call_outcome',
      'begin_apollo_provider_attempt',
      'begin_marketing_email_attempt',
      'check_event_capacity',
      'check_outbound_deliverability',
      'claim_campaign_outreach',
      'collect_production_incidents',
      'complete_growth_experiment',
      'defer_website_news_requests',
      'eddy_complete_sla_task',
      'eddy_record_incident_review',
      'escalate_holiday_sla',
      'expire_event_capacity_holds',
      'fail_apollo_provider_attempt',
      'fail_booking_hold',
      'finalize_apollo_provider_result',
      'finalize_marketing_email_attempt',
      'finalize_proposal_send',
      'finalize_sales_response_send',
      'finish_apollo_followon',
      'get_campaign_launch_checks',
      'get_daily_action_queue',
      'get_eddie_campaign_results',
      'get_eddie_sales_workspace',
      'get_first_party_funnel_summary',
      'get_lead_score_performance',
      'get_lead_source_roi',
      'get_live_sales_totals',
      'get_search_page_outcomes',
      'hold_booking_slot',
      'lead_has_paid_hosted_event',
      'lead_nurture_stop_reason',
      'normalize_campaign_value',
      'observe_final_production_certifications',
      'organic_drafts_needing_recovery',
      'prepare_audience_snapshot',
      'prepare_daily_growth_agenda',
      'prepare_distribution_queue',
      'prepare_growth_brief',
      'prepare_growth_experiment_queue',
      'process_paid_conversion',
      'process_synthetic_paid_conversion',
      'queue_approved_apollo_search',
      'queue_closed_lost_reactivations',
      'queue_sales_provider_check',
      'reconcile_checkout_payment',
      'reconcile_stripe_refund',
      'record_apollo_provider_result',
      'record_eddie_event_signal',
      'record_email_delivery_evidence',
      'record_email_send_result',
      'record_final_certification_attestation',
      'record_growth_experiment_transition',
      'record_hosted_event_cancellation',
      'record_warm_relationship_signal',
      'refresh_event_lead_scores',
      'refresh_social_measurement',
      'reserve_email_send',
      'reserve_website_news_request',
      'review_campaign_outreach',
      'sales_provider_readiness',
      'save_eddie_campaign_settings',
      'save_eddie_personalized_draft',
      'save_organic_review_draft',
      'score_event_lead',
      'score_prospect',
      'set_campaign_research',
      'settle_marketing_email_attempt',
      'sign_off_final_production_certification',
      'sync_inbound_lead',
      'transition_b2b_launch',
      'try_claim_magic_link_send',
      'website_advertising_safety_readiness',
      'claim_eddy_keyword_report'
    ]) union all
    select 'automation',unnest(array[
      'collect_production_incidents',
      'escalate_holiday_sla',
      'lead_has_paid_hosted_event',
      'observe_final_production_certifications',
      'prepare_audience_snapshot',
      'prepare_daily_growth_agenda',
      'prepare_distribution_queue',
      'prepare_growth_brief',
      'prepare_growth_experiment_queue',
      'queue_approved_apollo_search',
      'queue_closed_lost_reactivations',
      'record_warm_relationship_signal',
      'refresh_social_measurement',
      'score_prospect',
      'try_claim_magic_link_send'
    ])
  ), mismatches as (
    select e.namespace,e.name from expected e
    left join pg_namespace n on n.nspname=e.namespace
    left join pg_proc p on p.pronamespace=n.oid and p.proname=e.name
    group by e.namespace,e.name
    having count(p.oid)<>1 or bool_or(
      has_function_privilege('anon',p.oid,'execute')
      or has_function_privilege('authenticated',p.oid,'execute')
      or not has_function_privilege('service_role',p.oid,'execute'))
  )
  select string_agg(namespace||'.'||name,', ' order by namespace,name) into failed from mismatches;
  if failed is not null then raise exception 'Server function inventory or grants changed: %',failed; end if;

  if exists (
    select from pg_proc p where p.oid in ('automation.on_client_event_completed()'::regprocedure,
      'automation.process_rebooking_eligibilities(integer)'::regprocedure)
    and (p.prosecdef or p.proowner<>current_user::regrole or not coalesce('search_path=""'=any(p.proconfig),false)
      or exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner))
  ) then raise exception 'Unexpected automation owner, grants or search path'; end if;

  with expected(name) as (
    select unnest(array[
      'eddy_pending_call_outcomes',
      'eddy_previously_hosted',
      'eddy_review_directory',
      'eddy_sales_bookings',
      'eddy_sales_deals',
      'eddy_sales_history',
      'eddy_sales_leads',
      'eddy_sales_messages',
      'eddy_sales_outreach_drafts',
      'eddy_sales_payments',
      'eddy_sales_proposals',
      'eddy_sales_prospects',
      'eddy_sales_records',
      'eddy_sales_response_drafts',
      'eddy_sales_tasks'
    ])
  )
  select string_agg(e.name,', ' order by e.name) into failed from expected e
  left join pg_class c on c.relnamespace='public'::regnamespace and c.relname=e.name
  where c.oid is null or c.relkind<>'v' or not coalesce('security_invoker=true'=any(c.reloptions),false)
    or has_any_column_privilege('anon',c.oid,'select,insert,update,references')
    or has_any_column_privilege('authenticated',c.oid,'select,insert,update,references')
    or has_any_column_privilege('service_role',c.oid,'insert,update,references')
    or has_table_privilege('service_role',c.oid,'delete,truncate,trigger')
    or has_table_privilege('anon',c.oid,'delete,truncate,trigger')
    or has_table_privilege('authenticated',c.oid,'delete,truncate,trigger')
    or not has_table_privilege('service_role',c.oid,'select');
  if failed is not null then raise exception 'Unexpected Eddy view access: %',failed; end if;

  if exists (select from (values ('anon'),('authenticated'),('service_role')) r(name)
    where has_schema_privilege(name,'eddy_review','usage')
      or has_column_privilege(name,'eddy_review.historical_contacts','work_email','select')
      or has_any_column_privilege(name,'eddy_review.historical_contacts','insert,update')
      or has_any_column_privilege(name,'eddy_review.hosted_evidence','insert,update')
      or has_table_privilege(name,'eddy_review.historical_contacts','delete,truncate')
      or has_table_privilege(name,'eddy_review.hosted_evidence','delete,truncate'))
    then raise exception 'Private evidence access changed'; end if;

  if exists(select from pg_class where oid in ('public.clients'::regclass,'public.client_contacts'::regclass,
    'eddy_review.historical_contacts'::regclass,'eddy_review.hosted_evidence'::regclass,
    'public.rebooking_eligibilities'::regclass) and not relrowsecurity)
    or (select count(*) from pg_policies where schemaname='public' and tablename in ('clients','client_contacts'))<>6
    or (select count(*) from pg_trigger where tgenabled in ('O','A') and
      ((tgrelid='public.clients'::regclass and tgfoid='private.guard_client_account_profile_fields()'::regprocedure)
      or (tgrelid='public.client_contacts'::regclass and tgfoid='private.guard_client_contact_profile_fields()'::regprocedure)))<>2
    then raise exception 'Inspect RLS and portal protections'; end if;

  if exists (select from (values ('anon'),('authenticated')) r(name)
    where has_table_privilege(name,'public.rebooking_eligibilities','delete,truncate,trigger')
      or has_any_column_privilege(name,'public.rebooking_eligibilities','select,insert,update,references'))
    then raise exception 'Rebooking records accessible to API clients'; end if;

  if not has_schema_privilege('service_role','automation','usage')
    or not has_table_privilege('service_role','public.rebooking_eligibilities','insert')
    or exists(select from unnest(array['events','clients','client_contacts','deals','prospects','leads',
        'suppression_list','sequence_enrollments','bookings','system_config','stripe_events',
        'production_record_classification_status','deal_payments']) source_table
      where not has_table_privilege('service_role','public.'||source_table,'select'))
    then raise exception 'Missing service-side trigger privileges'; end if;
end $gate$;
