-- These public Website RPCs run as the backend caller. The service role must
-- also be able to execute their private implementations. No user role gains access.
revoke all on function
  automation.collect_production_incidents(),
  automation.escalate_holiday_sla(),
  automation.prepare_daily_growth_agenda(date),
  automation.prepare_distribution_queue(date),
  automation.prepare_growth_experiment_queue(),
  automation.upsert_incident(text,text,text,text,text,text,text,uuid,uuid,jsonb)
from public, anon, authenticated;

grant execute on function
  automation.collect_production_incidents(),
  automation.escalate_holiday_sla(),
  automation.prepare_daily_growth_agenda(date),
  automation.prepare_distribution_queue(date),
  automation.prepare_growth_experiment_queue(),
  automation.upsert_incident(text,text,text,text,text,text,text,uuid,uuid,jsonb)
to service_role;
