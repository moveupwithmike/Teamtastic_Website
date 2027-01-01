-- Read-only. Only aggregate permissions and status, no table contents.
with app(role_name) as (values ('anon'::text), ('authenticated'), ('service_role')),
evidence(rel) as (values ('net._http_response'::text), ('net.http_request_queue'), ('cron.job'), ('cron.job_run_details')),
access_matrix as (
  select role_name,rel,
    has_any_column_privilege(role_name,rel,'INSERT,UPDATE') or
    has_table_privilege(role_name,rel,'DELETE,TRUNCATE,TRIGGER') as can_change,
    rel like 'net.%' and has_any_column_privilege(role_name,rel,'SELECT') as can_read_transport
  from app cross join evidence
), prerequisites as (
  select
    (select bool_and(not has_sequence_privilege(role_name,'net.http_request_queue_id_seq','UPDATE'))
      from app) as sequence_safe,
    has_schema_privilege('postgres','net','USAGE')
      and has_table_privilege('postgres','net.http_request_queue','INSERT')
      and has_table_privilege('postgres','net.http_request_queue','SELECT')
      and has_table_privilege('postgres','net._http_response','SELECT')
      and has_sequence_privilege('postgres','net.http_request_queue_id_seq','USAGE')
      and has_schema_privilege('postgres','cron','USAGE')
      and has_table_privilege('postgres','cron.job','SELECT')
      and has_table_privilege('postgres','cron.job_run_details','SELECT') as dispatch_ready,
    has_schema_privilege('service_role','cron','USAGE')
      and has_table_privilege('service_role','cron.job','SELECT')
      and has_table_privilege('service_role','cron.job_run_details','SELECT')
      and current_setting('cron.timezone',true) in ('GMT','UTC') as monitor_ready
), assessment as (
  select count(*) filter(where can_change is not false) as unsafe_writes,
    count(*) filter(where can_read_transport is not false) as transport_reads,
    count(*)=12 as complete
  from access_matrix
)
select complete and unsafe_writes=0 and transport_reads=0 and sequence_safe is true
  and dispatch_ready is true and monitor_ready is true as trusted,
  unsafe_writes,transport_reads,sequence_safe,dispatch_ready,monitor_ready
from assessment cross join prerequisites;
