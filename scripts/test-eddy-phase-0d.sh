#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# A new disposable database only. No connection URL, mounted credentials,
# published ports or network. Never run these fixtures on a shared instance.
container=$(docker run --rm --pull never --detach --network none --memory 640m --cpus 2 \
  --tmpfs /var/lib/postgresql/data:rw,size=384m -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine -c jit=off)
cleanup() { docker rm -f "$container" >/dev/null; }
trap cleanup EXIT
for attempt in {1..90}; do
  if docker exec "$container" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1; then break; fi
  sleep 0.5
done
docker exec "$container" pg_isready -U postgres -h 127.0.0.1
docker exec "$container" mkdir -p /work/supabase /work/devtools/hosted-restricted-login-review
for dir in tests migrations review; do docker cp "supabase/$dir" "$container:/work/supabase/"; done
docker cp devtools/hosted-restricted-login-review/public-network-guard.sql "$container:/work/devtools/hosted-restricted-login-review/"
sql() { docker exec -i -w /work/supabase/tests "$container" psql -Xq -U postgres -v ON_ERROR_STOP=1 "$@"; }
for suite in eddy-verified-sales-reporting eddy-phase-0c eddy-phase-0d-portal eddy-phase-0d eddy-morning-sales-brief eddy-retention eddy-retention-timing eddy-retention-preview; do
  sql -f "$suite.sql" </dev/null
  echo "PASS $suite"
done

# Sanity check with stand-ins for the missing legacy catalog, then inject
# failures in independent transactions. No function under review is invoked.
sql <<'SQL'
\i fixtures/eddy-rebooking.sql
\i fixtures/eddy-permissions.sql
\i ../review/eddy-phase-0d-preflight.sql
rollback;
SQL
expect_denial() {
  local result
  if result=$(sql 2>&1 <<SQL
\i fixtures/eddy-rebooking.sql
\i fixtures/eddy-permissions.sql
$1
\i ../review/eddy-phase-0d-preflight.sql
SQL
); then echo "Expected preflight to deny $2" >&2; exit 1; fi
  grep -Fq "ERROR:  $2" <<<"$result" || { echo "$result" >&2; exit 1; }
}
expect_denial 'grant execute on function public.get_daily_action_queue() to authenticated;' 'Server function inventory'
expect_denial 'grant select on public.eddy_sales_records to anon;' 'Unexpected Eddy view'
expect_denial 'update public.system_config set prospecting_enabled=true;' 'Eddy outreach'
expect_denial 'create role eddy_handoff_login nologin;' 'Restricted login'
echo 'PASS preflight and four simulated permission/configuration changes'

# The guard must refuse the restricted-login experiment under PUBLIC network access.
if result=$(sql 2>&1 <<'SQL'
begin;
create schema net;
grant usage on schema net to public;
create function net.http_get(text) returns int language sql as $$select 0$$;
\i ../../devtools/hosted-restricted-login-review/public-network-guard.sql
SQL
); then echo 'Missing network guard' >&2; exit 1; fi
grep -q BLOCKED_PUBLIC_NETWORK_AUTHORITY <<<"$result" || { echo "$result" >&2; exit 1; }
echo 'PASS restricted login blocked'

sql -f eddy-prospect-research.sql </dev/null
echo "PASS eddy-prospect-research"

# These standalone regression files own their transactions. Install the base
# fixture in this disposable container, then run them before and after pause.
sql -f fixtures/eddy-reporting.sql
sql <<'SQL'
alter role service_role bypassrls;
alter table public.system_config add master_enabled bool, add marketing_reporting_sync_enabled bool;
insert into public.system_config values(true,null,true,true);
grant select on public.system_config to service_role;
alter table public.leads add referrer text;
alter table public.bookings add cancellation_reason text;
\i ../migrations/20261121152338_search_console_content_reporting.sql
\i ../migrations/20261230132005_eddy_search_blog_drafts.sql
\i ../migrations/20261230151820_eddy_keyword_planner_limit.sql
\i ../migrations/20261230153509_eddy_search_writer_guards.sql
\i eddy_keyword_limit.sql
\i ../migrations/20261230205638_pause_eddy_keyword_requests.sql
\i eddy_search_writer_guards.sql
set role service_role;
do $$
begin
  if public.claim_eddy_keyword_report()->>'status' is distinct from 'paused'
    or exists(select from public.eddy_keyword_days)
    or has_function_privilege('anon','public.claim_eddy_keyword_report()','execute')
    or has_function_privilege('authenticated','public.claim_eddy_keyword_report()','execute')
    then raise exception 'Planner pause or privilege failure'; end if;
end $$;
reset role;
begin;
\i ../migrations/20261231015057_separate_eddy_incidents_and_private_contact_review.sql
\i ../migrations/20261231023958_eddy_previously_hosted_review.sql
\i ../migrations/20261231062811_eddy_verified_sales_reporting.sql
commit;
\i eddy_previously_hosted.sql
SQL
echo 'PASS historical migrations, Planner limit and pause, weekly approval, Warm Prospects'
