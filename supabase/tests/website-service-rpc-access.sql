-- Literal RPC names from Git-tracked Website/server callers; no provider or permitted mutator executes.
begin;
create temporary table qa_rpc_inventory as
select n.nspname,p.proname,p.oid::regprocedure::text signature,
 format('%I.%I(%s)',n.nspname,p.proname,coalesce((select string_agg('null::'||format_type(a,null),', ' order by ord) from unnest(p.proargtypes::oid[]) with ordinality t(a,ord)),'')) invocation,
 has_function_privilege('anon',p.oid,'execute') anon_exec,
 has_function_privilege('authenticated',p.oid,'execute') authenticated_exec,
 has_function_privilege('service_role',p.oid,'execute') service_exec,
 p.prosecdef, p.proconfig
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','automation') and p.proname in ('get_lead_source_roi','get_live_sales_totals','get_first_party_funnel_summary','get_search_page_outcomes','expire_event_capacity_holds','check_event_capacity','get_lead_score_performance','get_campaign_launch_checks','sales_provider_readiness','get_eddie_campaign_results','queue_sales_provider_check','set_campaign_research','save_eddie_campaign_settings','record_eddie_event_signal','save_eddie_personalized_draft','review_campaign_outreach','fail_booking_hold','hold_booking_slot','check_outbound_deliverability','reconcile_stripe_refund','process_paid_conversion','reconcile_checkout_payment','record_email_send_result','prepare_distribution_queue','prepare_audience_snapshot','prepare_daily_growth_agenda','process_synthetic_paid_conversion','observe_final_production_certifications','sign_off_final_production_certification','record_final_certification_attestation','prepare_growth_brief','prepare_growth_experiment_queue','complete_growth_experiment','record_growth_experiment_transition','queue_approved_apollo_search','finalize_sales_response_send','normalize_campaign_value','score_event_lead','refresh_event_lead_scores','apply_post_call_outcome','finalize_proposal_send','record_hosted_event_cancellation','website_advertising_safety_readiness','save_organic_review_draft','collect_production_incidents','transition_b2b_launch','refresh_social_measurement','get_daily_action_queue','queue_closed_lost_reactivations','record_warm_relationship_signal','get_eddie_sales_workspace','try_claim_magic_link_send','escalate_holiday_sla','lead_nurture_stop_reason','lead_has_paid_hosted_event','score_prospect','sync_inbound_lead','record_email_delivery_evidence','organic_drafts_needing_recovery','begin_apollo_provider_attempt','advance_campaign_research','reserve_email_send','finalize_apollo_provider_result','record_apollo_provider_result','fail_apollo_provider_attempt','finish_apollo_followon','begin_marketing_email_attempt','settle_marketing_email_attempt','finalize_marketing_email_attempt','reserve_website_news_request','defer_website_news_requests','claim_campaign_outreach');
create temporary table qa_rpc_results(signature text, anon_blocked boolean,authenticated_blocked boolean,service_allowed boolean);
do $test$
declare f record; role_name text; denied boolean; anon_denied boolean; auth_denied boolean;
begin
 for f in select * from qa_rpc_inventory loop
   if f.anon_exec or f.authenticated_exec or not f.service_exec then raise exception 'Unexpected function permission for %',f.signature;end if;
   foreach role_name in array array['anon','authenticated'] loop
     execute format('set local role %I',role_name);
     denied:=false;
     begin execute 'select '||f.invocation;exception when insufficient_privilege then denied:=true;end;
     execute 'reset role';
     if not denied then raise exception '% executed %',role_name,f.signature;end if;
     if role_name='anon' then anon_denied:=denied;else auth_denied:=denied;end if;
   end loop;
   insert into qa_rpc_results values(f.signature,anon_denied,auth_denied,f.service_exec);
 end loop;
 execute 'set local role service_role';
 perform public.get_daily_action_queue();
 execute 'reset role';
 insert into qa_rpc_results values('actual permitted service get_daily_action_queue read',null,null,true);
end $test$;
select * from qa_rpc_results order by signature;
rollback;
