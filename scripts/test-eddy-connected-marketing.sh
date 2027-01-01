#!/usr/bin/env bash
# Exercise only the report SELECT against synthetic tables in an isolated database.
set -euo pipefail
cd "$(dirname "$0")/.."
container=$(docker run --rm --pull never --detach --network none --memory 512m --cpus 2 \
  --tmpfs /var/lib/postgresql/data:rw,size=256m -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine -c jit=off)
cleanup() { docker rm -f "$container" >/dev/null; }
trap cleanup EXIT
for attempt in {1..80}; do
  if docker exec "$container" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1; then break; fi
  sleep 0.5
done
{
  cat supabase/tests/eddy-connected-marketing.sql
  sed -n '/^with bounds as (/,/^from period p$/p' supabase/migrations/20270101145730_eddy_connected_marketing.sql
  cat <<'SQL'
;
do $$
declare
  doc jsonb;
  stats jsonb;
begin
  select report into strict doc from result;
  assert doc->>'expected'='5';
  assert doc->>'verified'='5' and doc->>'unattributed'='2', 'Exclude early and ambiguous links';
  select v->'metrics' into strict stats from jsonb_array_elements(doc->'items') v where v->>'metrics' is not null;
  assert stats @> '{"visits":1,"engaged":1,"attempts":1,"captures":2,"verified":3,"scored":1,"appointments":1,"deposits":1,"paidDeals":1,"cents":12000,"days":1}',stats::text;
  assert (select count(*) from jsonb_array_elements(doc->'items') v where v->>'collision'='true')=2;
  assert not (doc::text like '%secret-person%');
end $$;
rollback;
SQL
} | docker exec -i "$container" psql -Xq -U postgres -v ON_ERROR_STOP=1
echo "PASS connected marketing SELECT"
