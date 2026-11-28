-- Reject missing receipts even when a privileged recovery call passes SQL NULL.
alter table public.apollo_provider_attempts
 add constraint apollo_request_object check(jsonb_typeof(request)='object'),
 add constraint apollo_saved_response_array check(status not in ('accepted','recorded') or coalesce(jsonb_typeof(response)='array',false)),
 add constraint apollo_recorded_result_object check(status<>'recorded' or coalesce(jsonb_typeof(result)='object',false));
