-- Global provider budget, shared by all workers and manual/cron runs.
create table public.eddy_keyword_days (
  report_day date primary key,
  attempts smallint not null check (attempts between 1 and 3),
  attempted_at timestamptz not null,
  results jsonb check (jsonb_typeof(results) = 'array' and jsonb_array_length(results) <= 100)
);
alter table public.eddy_keyword_days enable row level security;
revoke all on public.eddy_keyword_days from public, anon, authenticated, service_role;
grant select, insert, update on public.eddy_keyword_days to service_role;

-- No caller-supplied date, limit or account. Serialize concurrent claims in
-- PostgreSQL. A failed request still consumes its slot. Cooldown exceeds
-- the full signed-request validity window, including allowable clock skew.
create function public.claim_eddy_keyword_report() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  t constant timestamptz := clock_timestamp();
  d constant date := (t at time zone 'UTC')::date;
  cached jsonb;
begin
  if not exists (select from public.system_config where id is true
                 and master_enabled and marketing_reporting_sync_enabled) then
    return jsonb_build_object('status','paused');
  end if;
  insert into public.eddy_keyword_days as daily (report_day,attempts,attempted_at)
    values (d,1,t)
    on conflict (report_day) do update
      set attempts = daily.attempts + 1, attempted_at = t
      where daily.results is null and daily.attempts < 3
        and daily.attempted_at < t - interval '2 minutes';
  if found then
    return jsonb_build_object('status','reserved','day',d);
  end if;
  select results into cached from public.eddy_keyword_days where report_day = d;
  if cached is not null then
    return jsonb_build_object('status','ready','results',cached);
  end if;
  return jsonb_build_object('status','rate limited');
end;
$$;
revoke all on function public.claim_eddy_keyword_report() from public, anon, authenticated;
grant execute on function public.claim_eddy_keyword_report() to service_role;
