-- The service-only observer reads job health with invoker rights.
grant usage on schema cron to service_role;
grant select on cron.job,cron.job_run_details to service_role;
