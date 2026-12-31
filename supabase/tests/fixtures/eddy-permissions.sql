alter table public.system_config add prospecting_enabled bool default false, add nurture_enabled bool default false, add phase3_drafting_enabled bool default false, add phase4_email_enabled bool default false, add organic_drafting_enabled bool default false, add proposal_email_enabled bool default false;
alter table public.client_contacts add user_id uuid;
alter table public.clients enable row level security;
alter table public.client_contacts enable row level security;
\ir eddy-portal-policies.sql
-- Only missing shared RPCs are represented by inert grant targets.
-- Validate the permission checker without calling any of the routines.
do $stub$
declare f text;
begin
for f in select unnest(array['public.advance_campaign_research',
  'public.apply_post_call_outcome',
  'public.begin_apollo_provider_attempt',
  'public.begin_marketing_email_attempt',
  'public.check_event_capacity',
  'public.check_outbound_deliverability',
  'public.claim_campaign_outreach',
  'public.collect_production_incidents',
  'public.complete_growth_experiment',
  'public.defer_website_news_requests',
  'public.eddy_complete_sla_task',
  'public.eddy_record_incident_review',
  'public.escalate_holiday_sla',
  'public.expire_event_capacity_holds',
  'public.fail_apollo_provider_attempt',
  'public.fail_booking_hold',
  'public.finalize_apollo_provider_result',
  'public.finalize_marketing_email_attempt',
  'public.finalize_proposal_send',
  'public.finalize_sales_response_send',
  'public.finish_apollo_followon',
  'public.get_campaign_launch_checks',
  'public.get_daily_action_queue',
  'public.get_eddie_campaign_results',
  'public.get_eddie_sales_workspace',
  'public.get_first_party_funnel_summary',
  'public.get_lead_score_performance',
  'public.get_lead_source_roi',
  'public.get_live_sales_totals',
  'public.get_search_page_outcomes',
  'public.hold_booking_slot',
  'public.lead_has_paid_hosted_event',
  'public.lead_nurture_stop_reason',
  'public.normalize_campaign_value',
  'public.observe_final_production_certifications',
  'public.organic_drafts_needing_recovery',
  'public.prepare_audience_snapshot',
  'public.prepare_daily_growth_agenda',
  'public.prepare_distribution_queue',
  'public.prepare_growth_brief',
  'public.prepare_growth_experiment_queue',
  'public.process_paid_conversion',
  'public.process_synthetic_paid_conversion',
  'public.queue_approved_apollo_search',
  'public.queue_closed_lost_reactivations',
  'public.queue_sales_provider_check',
  'public.reconcile_checkout_payment',
  'public.reconcile_stripe_refund',
  'public.record_apollo_provider_result',
  'public.record_eddie_event_signal',
  'public.record_email_delivery_evidence',
  'public.record_email_send_result',
  'public.record_final_certification_attestation',
  'public.record_growth_experiment_transition',
  'public.record_hosted_event_cancellation',
  'public.record_warm_relationship_signal',
  'public.refresh_event_lead_scores',
  'public.refresh_social_measurement',
  'public.reserve_email_send',
  'public.reserve_website_news_request',
  'public.review_campaign_outreach',
  'public.sales_provider_readiness',
  'public.save_eddie_campaign_settings',
  'public.save_eddie_personalized_draft',
  'public.save_organic_review_draft',
  'public.score_event_lead',
  'public.score_prospect',
  'public.set_campaign_research',
  'public.settle_marketing_email_attempt',
  'public.sign_off_final_production_certification',
  'public.sync_inbound_lead',
  'public.transition_b2b_launch',
  'public.try_claim_magic_link_send',
  'public.website_advertising_safety_readiness',
  'public.claim_eddy_keyword_report',
  'automation.collect_production_incidents',
  'automation.escalate_holiday_sla',
  'automation.lead_has_paid_hosted_event',
  'automation.observe_final_production_certifications',
  'automation.prepare_audience_snapshot',
  'automation.prepare_daily_growth_agenda',
  'automation.prepare_distribution_queue',
  'automation.prepare_growth_brief',
  'automation.prepare_growth_experiment_queue',
  'automation.queue_approved_apollo_search',
  'automation.queue_closed_lost_reactivations',
  'automation.record_warm_relationship_signal',
  'automation.refresh_social_measurement',
  'automation.score_prospect',
  'automation.try_claim_magic_link_send']) loop
 if not exists(select from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname||'.'||p.proname=f) then
   execute format('create function %s() returns integer language sql as ''select 1''',f);
   execute format('revoke execute on function %s() from public',f);
   execute format('grant execute on function %s() to service_role',f);
 end if;
end loop;
end $stub$;
revoke execute on function public.normalize_campaign_value(text,text), public.score_event_lead(uuid) from public;
grant execute on function public.normalize_campaign_value(text,text), public.score_event_lead(uuid) to service_role;
create view public.eddy_pending_call_outcomes with(security_invoker=true) as select 1 as mock;
grant select on public.eddy_pending_call_outcomes to service_role;
