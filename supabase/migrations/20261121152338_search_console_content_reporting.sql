create table if not exists public.marketing_performance_snapshots (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('google_analytics','google_search_console','google_ads','meta_ads')),
  snapshot_date date not null,
  metrics jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now(),
  error text,
  unique (platform,snapshot_date)
);
alter table public.marketing_performance_snapshots enable row level security;
revoke all on public.marketing_performance_snapshots from public,anon,authenticated;
grant select,insert,update,delete on public.marketing_performance_snapshots to service_role;
create index if not exists marketing_performance_snapshots_recent_idx on public.marketing_performance_snapshots(platform,snapshot_date desc);
alter table public.system_config add column if not exists marketing_reporting_sync_enabled boolean not null default false;

create table public.search_content_suggestions (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  kind text not null check (kind in ('article','update')),
  title text not null,
  target_path text not null check (target_path ~ '^/[a-z0-9/-]*$'),
  query text not null,
  brief text not null,
  evidence jsonb not null,
  status text not null default 'proposed' check (status in ('proposed','approved','rejected')),
  decision_notes text,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'proposed' and decided_at is null and decided_by is null)
    or (status <> 'proposed' and decided_at is not null and decided_by is not null))
);
alter table public.search_content_suggestions enable row level security;
revoke all on public.search_content_suggestions from public,anon,authenticated;
grant select,insert on public.search_content_suggestions to service_role;
grant update(title,brief,status,decision_notes,decided_by,decided_at) on public.search_content_suggestions to service_role;
create index search_content_suggestions_created_idx on public.search_content_suggestions(created_at desc);

create function public.search_page_path(p_value text) returns text
language sql immutable security invoker set search_path='' as $$
  select case
    when p_value ~ '^/[^/]' or p_value = '/' then
      coalesce(nullif(rtrim(split_part(split_part(p_value,'?',1),'#',1),'/'),''),'/')
    when p_value ~ '^https://(www[.])?teamtastic[.]events(/|$)' then
      coalesce(nullif(rtrim(split_part(split_part(regexp_replace(p_value,'^https://(www[.])?teamtastic[.]events',''),'?',1),'#',1),'/'),''),'/')
    else null end
$$;
revoke all on function public.search_page_path(text) from public,anon,authenticated;
grant execute on function public.search_page_path(text) to service_role;

create function public.get_search_page_outcomes(p_days integer default 28)
returns table(page text,inquiries bigint,booked_calls bigint,google_organic_inquiries bigint,google_organic_booked_calls bigint)
language sql stable security invoker set search_path='' as $$
  with attributed as (
    select l.id,public.search_page_path(coalesce(l.context->>'entry_page',l.landing_page)) page,
      ((lower(coalesce(l.utm_source,''))='google' and lower(coalesce(l.utm_medium,''))='organic')
        or (nullif(l.utm_source,'') is null and nullif(l.utm_medium,'') is null
          and coalesce(l.context->>'entry_referrer',l.referrer,'') ~ '^https?://([^/]+[.])?google[.][a-z.]+(/|$)')) as google_organic,
      exists(select 1 from public.bookings b where b.lead_id=l.id and b.status in ('confirmed','completed')
        and coalesce(b.context->>'synthetic_test','false')<>'true') booked
    from public.leads l
    where l.created_at>=now()-make_interval(days=>least(greatest(p_days,1),365))
      and coalesce(l.context->>'synthetic_test','false')<>'true'
      and not exists(select 1 from public.bookings b where b.lead_id=l.id and b.cancellation_reason='Internal scheduler test')
  )
  select page,count(*),count(*) filter(where booked),count(*) filter(where google_organic),
    count(*) filter(where google_organic and booked)
  from attributed where page is not null group by page order by count(*) desc,page
$$;
revoke all on function public.get_search_page_outcomes(integer) from public,anon,authenticated;
grant execute on function public.get_search_page_outcomes(integer) to service_role;
