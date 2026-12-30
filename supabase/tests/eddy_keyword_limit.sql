-- Run inside an isolated database with the quota migration applied.
begin;
do $test$
declare
  d date := (clock_timestamp() at time zone 'UTC')::date;
  i integer;
begin
  if has_function_privilege('anon','public.claim_eddy_keyword_report()','execute')
    or has_function_privilege('authenticated','public.claim_eddy_keyword_report()','execute')
    or has_table_privilege('anon','public.eddy_keyword_days','select')
    or has_table_privilege('authenticated','public.eddy_keyword_days','select') then
    raise exception 'client exposed';
  end if;
  set local role service_role;
  for i in 1..3 loop
    if public.claim_eddy_keyword_report()->>'status' <> 'reserved' then raise exception 'expected reservation'; end if;
    if public.claim_eddy_keyword_report()->>'status' <> 'rate limited' then raise exception 'replay allowed'; end if;
    update public.eddy_keyword_days set attempted_at = attempted_at - interval '3 minutes' where report_day=d;
  end loop;
  if public.claim_eddy_keyword_report()->>'status' <> 'rate limited' then raise exception 'daily limit exceeded'; end if;
  update public.eddy_keyword_days set results = '[]' where report_day=d;
  if public.claim_eddy_keyword_report()->>'status' <> 'ready' then raise exception 'cache bypassed'; end if;
  if (select attempts from public.eddy_keyword_days where report_day=d) <> 3 then raise exception 'wrong count'; end if;
end;
$test$;
rollback;
