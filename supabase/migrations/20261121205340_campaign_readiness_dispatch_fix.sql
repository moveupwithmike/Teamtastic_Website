do $$ declare def text; begin
 select pg_get_functiondef('public.queue_sales_provider_check()'::regprocedure) into def;
 def:=replace(def,'''Authorization'',''Bearer ''||secret','''x-webhook-secret'',secret');
 execute def;
end $$;
grant execute on function automation.observe_final_production_certifications() to service_role;
grant execute on function automation.score_prospect(uuid) to service_role;
