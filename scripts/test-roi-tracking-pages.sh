#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container_name="eddy-roi-tracking-$$"
image="postgres:17-alpine"
docker info --format '{{.ServerVersion}}'
docker run --pull never --detach --name "$container_name" --label eddy.qa.scope=roi-query-local --network none --memory 384m --cpus 1 --tmpfs /var/lib/postgresql/data:rw,size=256m -e POSTGRES_HOST_AUTH_METHOD=trust "$image" >/dev/null
cleanup() { docker rm --force "$container_name" >/dev/null; }
trap cleanup EXIT
ready=false
for attempt in $(seq 1 40); do
 if docker exec "$container_name" pg_isready -U postgres >/dev/null 2>&1; then ready=true;break;fi
 sleep 0.25
done
if [ "$ready" != true ]; then docker logs "$container_name";exit 1;fi
docker stats --no-stream --format 'Before SQL: {{.MemUsage}} / {{.CPUPerc}}' "$container_name"
{
 cat supabase/tests/roi-tracking-pages-fixture.sql
 printf '\nBEGIN;\n'
 cat <<'SQL'
create temp table qa_restore as
  select pg_get_functiondef('public.get_lead_source_roi(integer)'::regprocedure) as original_definition;
SQL
 cat supabase/migrations/20261217230344_normalize_website_roi_tracking_pages.sql
 cat supabase/tests/roi-tracking-pages.sql
 # Replay CREATE OR REPLACE before the second validation; no data rewrite.
 cat supabase/migrations/20261217230344_normalize_website_roi_tracking_pages.sql
 cat supabase/tests/roi-tracking-pages.sql
 cat <<'SQL'
-- Restore the exact pre-migration routine in this disposable database.
do $restore$begin execute (select original_definition from qa_restore); end$restore$;
drop function public.website_roi_page_key(text);
select public.qa_assert('Manual rollback preserves grants',
  (select proacl::text from pg_proc where oid='public.get_lead_source_roi(integer)'::regprocedure)
    is not distinct from (select function_acl from qa_baseline));
select public.qa_assert('Manual rollback restores report definition',md5(pg_get_functiondef('public.get_lead_source_roi(integer)'::regprocedure))=(select function_hash from qa_baseline));
select public.qa_assert('Manual rollback removes helper',to_regprocedure('public.website_roi_page_key(text)') is null);
select public.qa_assert('Manual rollback preserves source rows',public.qa_original_rows_hash()=(select rows_hash from qa_baseline));
SQL
 printf '\nROLLBACK;\n'
 cat <<'SQL'
select public.qa_assert('Rollback restores report definition',md5(pg_get_functiondef('public.get_lead_source_roi(integer)'::regprocedure))=(select function_hash from qa_baseline));
select public.qa_assert('Rollback removes new helper',to_regprocedure('public.website_roi_page_key(text)') is null);
select public.qa_assert('Rollback preserves complete original rows',public.qa_original_rows_hash()=(select rows_hash from qa_baseline));
SQL
} | docker exec -i "$container_name" psql -U postgres --set ON_ERROR_STOP=1
docker stats --no-stream --format 'After SQL: {{.MemUsage}} / {{.CPUPerc}}' "$container_name"
printf 'PASS: fictional database, migration replay, denied/permitted access, original integrity and rollback\n'
