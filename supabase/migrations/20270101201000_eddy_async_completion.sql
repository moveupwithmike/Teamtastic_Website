-- LOCAL DRAFT. Apply only as one transaction after the corrected safeguards.
-- No cron activation, HTTP calls, credentials, payload retention or business writes.
-- pg_cron supplies job_pid after the dispatcher starts. Bind it after commit.
-- Run this check before instrumentation and again at collection. Never try
-- to alter platform grants here. The stand-alone SELECT is in scripts/eddy-scheduler.
create function automation.eddy_evidence_trusted()
returns boolean language sql stable security invoker set search_path='' as $evidence$
select trusted from (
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
from assessment cross join prerequisites
) as decision
$evidence$;
revoke all on function automation.eddy_evidence_trusted() from public,anon,authenticated,service_role;

do $guard$
begin
  if session_user <> 'postgres' or current_user <> 'postgres'
    or automation.eddy_evidence_trusted() is not true then
    raise exception 'untrusted_scheduler_evidence_permissions';
  end if;
end
$guard$;

create table automation.eddy_dispatch (
  batch uuid primary key default gen_random_uuid(),
  job_id bigint not null, job_name text not null, pid integer not null,
  captured timestamptz not null default clock_timestamp(),
  expected int not null check(expected between 0 and 100),
  check(expected=1 or job_name='retry-pending-lead-notifications'
    or (job_name='process-event-lifecycle-jobs' and expected=0))
);
create index eddy_capture_time on automation.eddy_dispatch(captured);
create table automation.eddy_async_request (
  batch uuid not null references automation.eddy_dispatch(batch) on delete cascade,
  net_id bigint primary key check(net_id>0),
  request_key uuid not null unique default gen_random_uuid(),
  delivery_ids uuid[]
);
create index eddy_batch_keys on automation.eddy_async_request(batch);
alter table automation.eddy_dispatch enable row level security;
alter table automation.eddy_async_request enable row level security;
revoke all on automation.eddy_dispatch,automation.eddy_async_request from public,anon,authenticated,service_role;

-- Bind each dispatch to the reviewed command and the exact endpoint, including host.
create function automation.eddy_async_contract()
returns table(name text, command text, target_hash text)
language sql immutable security invoker set search_path='' as $contract$
  values
    ('conversion-health-monitor','select automation.trigger_conversion_health_monitor();','4371936b1c88ec60c117947bead55ddfdc7610cdeefd42ffd44a6fae3295cd1b'),
    ('gmail-reply-ingestion','select automation.trigger_gmail_reply_ingestion();','015d889104daea3d26a80400f4aeb6f89a50e2e77e8baadd0aa5a5793465cc6f'),
    ('teamtastic-daily-report','select automation.trigger_daily_sales_report();','59c57f7967bb065168e6d61e179574831a884e4ba5f7b6b399fb9946bdd31441'),
    ('sync-marketing-performance','select automation.trigger_marketing_performance_sync();','35120e9246f9430587408d7fdc2f20a6fa2470311b89f9ee678b97e10d576268'),
    ('retry-pending-lead-notifications','select public.retry_pending_lead_notifications();','7a0e207d497f35e1dc28b7c1cce0fc25ba5c021f87f1ff445b718e57c5c123f9'),
    ('process-event-lifecycle-jobs','select public.trigger_event_lifecycle_worker();','22daa25da5238f64829dfb71ce6037d83a6719e9437166f60afcd921ea084033')
$contract$;
revoke all on function automation.eddy_async_contract() from public,anon,authenticated,service_role;

create function automation.eddy_note_dispatch(p_name text,p_ids bigint[])
returns void language plpgsql security invoker set search_path='' as $capture$
declare
  j record;
  b uuid;
  n int:=cardinality(p_ids);
  k bigint;
  ids uuid[];
  lead uuid;
begin
  if session_user<>'postgres' or current_user<>'postgres' or n is null or n>100 then return; end if;
  select c.target_hash,jb.jobid into strict j
  from automation.eddy_async_contract() c join cron.job jb on c.name=jb.jobname
  where c.name=p_name and jb.active and jb.username='postgres' and jb.database=current_database()
    and jb.command=c.command and current_query()=c.command;
  if p_name='retry-pending-lead-notifications' and exists (
    select 1 from public.notification_deliveries where status='review_required'
      or (status='sending' and updated_at<now()-interval '5 minutes')
  ) then return; end if;
  insert into automation.eddy_dispatch(job_id,job_name,pid,expected)
    values(j.jobid,p_name,pg_backend_pid(),n) returning batch into b;
  foreach k in array p_ids loop
    -- pg_net requests are visible in this transaction before asynchronous pickup.
    select case when p_name='retry-pending-lead-notifications'
           then (convert_from(q.body,'UTF8')::jsonb->>'lead_id')::uuid end into strict lead
      from net.http_request_queue q where q.id=k and q.method='POST'
      and encode(sha256(convert_to(q.url,'UTF8')),'hex')=j.target_hash;
    ids:=null;
    if p_name='retry-pending-lead-notifications' then
      select array_agg(id) into ids from public.notification_deliveries
        where lead_id=lead and notification_type in ('customer_confirmation','internal_email');
      if cardinality(ids) is distinct from 2 then raise exception 'missing_delivery_pair'; end if;
    end if;
    insert into automation.eddy_async_request(batch,net_id,delivery_ids) values(b,k,ids);
  end loop;
exception when others then
  -- Discard this entire manifest. Never interrupt dispatch or emit provider data.
  return;
end
$capture$;
revoke all on function automation.eddy_note_dispatch(text,bigint[]) from public,anon,authenticated,service_role;

-- Instrument only known bodies with the original signature, grants and owner.
-- Do not turn missing secrets, pause, cooldown or outstanding work into empty runs.
do $hooks$
declare
  spec record;
  original text;
  ddl text;
  hook text;
  anchor text;
  call text;
begin
  for spec in select * from (values
    ('conversion-health-monitor','automation.trigger_conversion_health_monitor()'::regprocedure,'da8c04df4b8a34ceb4e3b168157dfa1cf4ce6c4b38adde36b954adeeade85a10',false),
    ('gmail-reply-ingestion','automation.trigger_gmail_reply_ingestion()'::regprocedure,'b7ebc38e2a0f2b9d342ba7c4f1185d38ecf12a1fd848abbc027294c958968525',false),
    ('teamtastic-daily-report','automation.trigger_daily_sales_report()'::regprocedure,'07d551b65fecf1283466025aea76ec272602221fe444b89661a17fa1099ec024',false),
    ('sync-marketing-performance','automation.trigger_marketing_performance_sync()'::regprocedure,'22317c0c7a0542bf2ad44dfd3f4a37bb1bd6ad366b6700b157e7d26c401fc2a7',false),
    ('retry-pending-lead-notifications','public.retry_pending_lead_notifications()'::regprocedure,'ec55645bcfc49abfacdd2459a441d125ca3636eb7cb578a967ec71914fc37afd',true),
    ('process-event-lifecycle-jobs','public.trigger_event_lifecycle_worker()'::regprocedure,'25375abb522ab18769c5ca422ff799c2e5622a53f5880f1ea9d6f903911b391d',true)
  ) as pins(name,func,body_hash,is_definer) loop
    select pg_get_functiondef(p.oid) into strict original from pg_proc p
    where p.oid=spec.func and p.proowner='postgres'::regrole
      and p.prosecdef=spec.is_definer and p.prolang=(select oid from pg_language where lanname='plpgsql')
      and p.proconfig=array['search_path=""']
      and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=spec.body_hash;
    ddl:=original;
    hook:=format('if session_user=''postgres'' and current_user=''postgres'' then perform automation.eddy_note_dispatch(%L,',spec.name);
    if spec.name='process-event-lifecycle-jobs' then
      anchor:='or (j.status = ''processing'' and j.lease_expires_at < now())' || E'\n  ) then';
      ddl:=replace(ddl,anchor,anchor||E'\n    '||hook||'''{}''::bigint[]); end if;');
      if ddl=original then raise exception 'empty_scan_anchor_changed'; end if;
      anchor:=E'\n  set last_request_id = v_request_id,';
      if strpos(ddl,anchor)=0 then raise exception 'worker_anchor_changed'; end if;
      ddl:=replace(ddl,E'  update private.event_lifecycle_worker_dispatch_state'||anchor,
        '  '||hook||'array[v_request_id]); end if;'||E'\n  update private.event_lifecycle_worker_dispatch_state'||anchor);
      if strpos(ddl,'array[v_request_id]')=0 then raise exception 'worker_capture_missing'; end if;
    elsif spec.name='sync-marketing-performance' then
      ddl:=replace(ddl,'return request_id;',hook||'array[request_id]); end if; return request_id;');
    else
      call:=substring(ddl from 'perform (net\.http_post\([^;]*\));');
      if call is null then raise exception 'request_anchor_changed'; end if;
      if spec.name='retry-pending-lead-notifications' then
        ddl:=replace(ddl,'pending_lead record;','pending_lead record; eddy_ids bigint[] := ''{}'';');
        ddl:=replace(ddl,'perform '||call||';','eddy_ids:=array_append(eddy_ids,'||call||');');
        ddl:=replace(ddl,'end loop;','end loop; '||hook||'eddy_ids); end if;');
      else
        ddl:=replace(ddl,E'\ndeclare',E'\ndeclare eddy_id bigint;');
        ddl:=replace(ddl,'perform '||call||';','eddy_id:='||call||'; '||hook||'array[eddy_id]); end if;');
      end if;
    end if;
    if ddl=original or strpos(ddl,hook)=0 then raise exception 'capture_anchor_changed'; end if;
    execute ddl;
  end loop;
end
$hooks$;

-- Inspect only a private, correlated response. Never return its contents or errors.
create function automation.eddy_business_outcome(
  p_name text,p_captured timestamptz,p_received timestamptz,p_ids uuid[],p_body text
) returns text language plpgsql stable security invoker set search_path='' as $result$
declare
  x jsonb;
  day text:=to_char(p_captured at time zone 'America/New_York','YYYY-MM-DD');
  key text;
  total integer:=0;
begin
  if p_body is null or octet_length(p_body)>65536 or not (p_body is json object with unique keys)
    then return null; end if;
  x:=p_body::jsonb;
  if x ?| array['error','reason','skipped','classification_blocked','external_send'] then return null; end if;
  case p_name
    when 'conversion-health-monitor' then
      if x @> '{"status":"healthy","persisted":true,"checks_failed":0,"checks_passed":15}'
        and x->'pages'='["/virtual-holiday-party","/virtual-year-end-team-celebration","/virtual-holiday-party-for-large-groups"]'::jsonb
        and exists(select 1 from public.conversion_health_runs h
          where id=(x->>'run_id')::uuid and status='healthy' and error is null
          and checks_failed=0 and checks_passed=15 and started_at>=p_captured
          and completed_at between started_at and p_received)
      then return 'audit_healthy'; end if;
    when 'gmail-reply-ingestion' then
      foreach key in array array['processed','inserted','skipped_automated','skipped_unmatched'] loop
        if jsonb_typeof(x->key) is distinct from 'number'
           or (x->>key) !~ '^(0|[1-9][0-9]?)$' then return null; end if;
        if key<>'processed' then total:=total+(x->>key)::integer; end if;
      end loop;
      if x->'sync_completed'='true'::jsonb and (x->>'processed')::int between total and 50
      then return 'sync_completed'; end if;
    when 'teamtastic-daily-report' then
      if x->'sent'='true'::jsonb and x->>'report_date'=day
        and exists(select 1 from public.daily_reports where report_date=day::date
          and status='sent' and nullif(btrim(provider_message_id),'') is not null
          and last_error is null and sent_at between p_captured and p_received)
      then return 'report_sent'; end if;
    when 'sync-marketing-performance' then
      if x->'synced'='true'::jsonb and x->>'snapshot_date'=day
        and x->'results'->>'google_search_console'='dedicated_collector'
        and x->'results' ?& array['google_analytics','google_ads','meta_ads']
        and (select count(*)=4 and count(*) filter (where value='synced')>0
          and bool_and(coalesce(case when p.key='google_search_console' then value='dedicated_collector'
            else value='not_connected' or (value='synced' and exists(
              select 1 from public.marketing_performance_snapshots m where m.platform=p.key
              and m.snapshot_date=day::date and m.error is null and m.fetched_at between p_captured and p_received))
            end,false)) from jsonb_each_text(x->'results') p)
      then return 'sync_saved'; end if;
    when 'process-event-lifecycle-jobs' then
      -- Idle is certified only by the local queue check, never by an empty claim after dispatch.
      if x->'success'='true'::jsonb and jsonb_typeof(x->'claimed')='number'
        and x->>'claimed' ~ '^([1-9]|10)$' and (x->>'claimed')::int=jsonb_array_length(x->'results')
        and (select count(*)=count(distinct (item->>'job_id')::uuid)
          and bool_and(coalesce(item->>'status'='succeeded' and exists(
            select 1 from public.event_jobs e where e.id=(item->>'job_id')::uuid
            and e.status='succeeded' and e.completed_at between p_captured and p_received),false))
          from jsonb_array_elements(x->'results') item)
      then return 'jobs_reconciled'; end if;
    when 'retry-pending-lead-notifications' then
      if x->'success'='true'::jsonb
        and x->'notifications'='{"customer_confirmation":"sent","internal_email":"sent"}'::jsonb
        and (select count(*)=2 and count(distinct notification_type)=2 and count(distinct lead_id)=1
          from public.notification_deliveries d where d.id=any(p_ids) and status='sent'
          and notification_type in ('customer_confirmation','internal_email')
          and last_error is null and nullif(btrim(provider_message_id),'') is not null)
      then return 'notification_reconciled'; end if;
    else return null;
  end case;
  return null;
exception when others then return null;
end
$result$;
revoke all on function automation.eddy_business_outcome(text,timestamptz,timestamptz,uuid[],text)
  from public,anon,authenticated,service_role;

-- Owner only. Call periodically in a separate transaction after the scheduled
-- commands have finished. No automatic scheduling, retry or provider action.
create function automation.eddy_collect_completions()
returns integer language plpgsql security invoker set search_path='' as $collect$
declare
  b record;
  r record;
  keys uuid[];
  results jsonb;
  added integer:=0;
begin
  if session_user<>'postgres' or current_user<>'postgres' then raise exception 'owner_required'; end if;
  if automation.eddy_evidence_trusted() is not true then
    raise exception 'untrusted_scheduler_evidence_permissions';
  end if;
  if exists (
    select 1 from unnest(array['anon','authenticated','service_role']) a
    cross join unnest(array['net._http_response','net.http_request_queue','cron.job','cron.job_run_details']) rel
    where has_any_column_privilege(a,rel,'INSERT,UPDATE') or has_table_privilege(a,rel,'DELETE,TRUNCATE')
  ) then raise exception 'untrusted_scheduler_evidence_permissions'; end if;
  for b in
    with candidates as (
      select m.batch,m.job_name,m.job_id,m.captured,m.expected,d.runid,d.start_time,d.end_time,
        count(*) over(partition by m.batch) as run_count,
        count(*) over(partition by d.runid) as batch_count
      from automation.eddy_dispatch m
      join automation.eddy_async_contract() c on c.name=m.job_name
      join cron.job j on j.jobid=m.job_id and j.jobname=m.job_name and j.command=c.command
      join cron.job_run_details d on d.jobid=j.jobid and d.job_pid=m.pid
        and m.captured between d.start_time and d.end_time and d.command=c.command
      where j.active and j.username='postgres' and j.database=current_database()
        and d.username=j.username and d.database=j.database and d.status='succeeded'
        and m.captured>=now()-interval '25 hours'
        and d.end_time between now()-interval '10 minutes' and now()
    )
    select f.* from candidates f
      where f.run_count=1 and f.batch_count=1
        and not exists(select 1 from automation.eddy_scheduler_completion e
          where e.run_id=f.runid or e.batch_id=f.batch)
      order by f.end_time limit 200
  loop
    begin
      if not exists(select 1 from automation.eddy_dispatch where batch=b.batch for update skip locked)
        then continue; end if;
      keys:='{}'; results:='[]';
      for r in
        select q.request_key,
          automation.eddy_business_outcome(b.job_name,b.captured,h.created,q.delivery_ids,h.content) outcome
        from automation.eddy_async_request q
        join net._http_response h on h.id=q.net_id
        where q.batch=b.batch and h.status_code=200 and h.timed_out is false and h.error_msg is null
          and h.created between b.captured and least(now(),b.end_time+interval '10 minutes')
          and (select count(*) from net._http_response other where other.id=q.net_id)=1
      loop
        keys:=array_append(keys,r.request_key);
        results:=results||jsonb_build_object('request_id',r.request_key,'outcome',r.outcome);
      end loop;
      if cardinality(keys)<>b.expected or (select count(*) from automation.eddy_async_request where batch=b.batch)<>b.expected
        or not automation.eddy_completion_matches(b.job_name,keys,results,b.expected=0) then continue; end if;
      perform automation.eddy_record_scheduler_completion(b.job_name,b.job_id,b.runid,
        b.start_time,b.end_time,b.batch,keys,results,b.expected=0);
      added:=added+1;
    exception when unique_violation then continue;
    end;
  end loop;
  -- Only ephemeral private correlation rows expire. Never delete receipts, cron
  -- history, provider results, leads, jobs or outbox records.
  delete from automation.eddy_dispatch where batch in (
    select batch from automation.eddy_dispatch where captured<now()-interval '25 hours'
    order by captured limit 500 for update skip locked
  );
  return added;
end
$collect$;
revoke all on function automation.eddy_collect_completions() from public,anon,authenticated,service_role;
