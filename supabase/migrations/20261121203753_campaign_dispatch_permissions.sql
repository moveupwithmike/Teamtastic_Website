-- Invoker dispatch helpers need their existing service role to execute them;
-- no new browser permissions or security-definer bypass is introduced.
grant execute on function automation.trigger_phase3_apollo_discovery(),
  automation.trigger_phase3_apollo_enrichment(),automation.trigger_phase3_draft_pipeline(),
  automation.queue_selected_apollo_candidates() to service_role;
