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
  query=supabase/migrations/20270101152900_eddy_closing_review.sql
  cat supabase/tests/eddy-closing.sql
  echo 'create function automation.eddy_closing_separate(deal_key int) returns boolean language sql stable as $$'
  sed -n '/^  select not exists (/,/^  where d.id=deal_key$/p' "$query"
  echo '$$; create temporary view result(doc) as'
  sed -n '/^with deals as materialized (/,/^from inbox$/p' "$query"
  cat <<'SQL'
;
create temporary view item as select doc->'items'->0 v from result;
do $$
begin
  assert (select doc->>'expected'='1' and jsonb_array_length(doc->'items')=1 and doc->>'mailboxCurrent'='true' from result);
  assert (select v @> '{"deal":1,"identityConflict":false,"paymentConflict":false,"openReply":false,
    "offer":{"id":8,"priceApproved":true,"requestValid":true,"dueCents":30000},
    "event":{"duration":60},"hold":{"event":3,"duration":60}}' from item);
  assert (select doc::text not like '%secret-token%' and doc::text not like '%private@example%' from result);
  update event_capacity_hosts set user_id=22;
  assert (select v->'hold'='null'::jsonb from item);
  update event_capacity_hosts set user_id=21;
  insert into event_capacity_holds select * from event_capacity_holds;
  assert (select v->'hold'='null'::jsonb from item);
  update eddy_sales_leads set prospect_id=2;
  assert (select v->>'identityConflict'='true' from item);
  update eddy_sales_leads set prospect_id=1;
  update payment_requests set quoted_total_cents=30000;
  assert (select v#>>'{offer,requestValid}'='false' from item);
  update payment_requests set quoted_total_cents=120000,status='paid';
  assert (select v->>'paymentConflict'='true' from item);
  insert into eddy_sales_messages values(1,'inbound',now(),now());
  insert into deal_payments values(10,1,11);
  insert into stripe_events values(11,5,6,9,'secret-token',true,'paid');
  insert into eddy_sales_payments values(10,1,1,300,'usd','deposit',now());
  assert (select v @> '{"openReply":true,"paymentConflict":false,"payments":[{"amountCents":30000}]}' from item);
  insert into refunds values(null,'secret-token');
  assert (select v->>'paymentConflict'='true' from item);
  update events set cancelled_at=now();
  assert (select doc->>'expected'='0' from result);
end $$;
rollback;
SQL
} | docker exec -i "$container" psql -Xq -U postgres -v ON_ERROR_STOP=1
echo "PASS closing SELECT"
