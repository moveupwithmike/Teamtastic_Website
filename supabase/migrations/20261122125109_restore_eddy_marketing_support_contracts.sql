-- Restore reviewed Website-only marketing contracts. All new execution
-- switches default OFF. No seed approvals, provider calls or cron jobs.


create table public.marketing_recommendations (
  id uuid primary key default gen_random_uuid(),
  recommendation_type text not null check (recommendation_type in ('advertising','seo','landing_page','competitor','customer_trend')),
  title text not null,
  target_customer text not null,
  occasion text,
  platform text not null,
  suggested_daily_budget_cents integer not null default 0 check (suggested_daily_budget_cents between 0 and 100000),
  test_days integer not null default 0 check (test_days between 0 and 90),
  proposed_keywords text[] not null default '{}',
  proposed_audience text,
  advertisement_text text,
  creative_brief text,
  landing_page text,
  expected_result text not null,
  reason text not null,
  evidence jsonb not null default '{}'::jsonb,
  source_type text not null default 'owner_plan',
  source_id text,
  fingerprint text not null unique,
  status text not null default 'proposed' check (status in ('proposed','approved','rejected','prepared','archived')),
  decision_notes text,
  decided_at timestamptz,
  decided_by text,
  prepared_at timestamptz,
  prepared_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index marketing_recommendations_status_created_idx
  on public.marketing_recommendations(status, created_at desc);

alter table public.marketing_recommendations enable row level security;
revoke all on table public.marketing_recommendations from public, anon, authenticated;
grant select, insert, update, delete on table public.marketing_recommendations to service_role;

drop trigger if exists marketing_recommendations_touch_updated_at on public.marketing_recommendations;
create trigger marketing_recommendations_touch_updated_at before update on public.marketing_recommendations
for each row execute function automation.touch_updated_at();

create table public.marketing_asset_drafts (
  id uuid primary key default gen_random_uuid(),
  draft_type text not null check (draft_type in ('advertising_campaign','landing_page_content','customer_proposal')),
  recommendation_id uuid references public.marketing_recommendations(id) on delete set null,
  deal_id uuid references public.deals(id) on delete set null,
  title text not null,
  body_text text not null,
  metadata jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','review','approved','archived')),
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index marketing_asset_drafts_status_created_idx
  on public.marketing_asset_drafts(status, created_at desc);

alter table public.marketing_asset_drafts enable row level security;
revoke all on table public.marketing_asset_drafts from public, anon, authenticated;
grant select, insert, update, delete on table public.marketing_asset_drafts to service_role;

drop trigger if exists marketing_asset_drafts_touch_updated_at on public.marketing_asset_drafts;
create trigger marketing_asset_drafts_touch_updated_at before update on public.marketing_asset_drafts
for each row execute function automation.touch_updated_at();



alter table public.system_config
  add column if not exists family_competitor_research_enabled boolean not null default false;

create table public.family_competitor_sources (
  id uuid primary key default gen_random_uuid(),
  source_key text not null unique,
  name text not null,
  public_url text not null,
  audience text not null default 'family_private_events',
  enabled boolean not null default true,
  last_checked_at timestamptz,
  last_changed_at timestamptz,
  last_http_status integer,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (public_url ~ '^https://')
);

create table public.family_competitor_snapshots (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.family_competitor_sources(id) on delete cascade,
  content_hash text not null,
  page_title text,
  page_description text,
  content_excerpt text not null,
  http_status integer not null,
  fetched_at timestamptz not null default now(),
  unique (source_id, content_hash)
);

create table public.family_competitor_research_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running' check (status in ('running','completed','partial','failed','skipped')),
  sources_checked integer not null default 0,
  sources_changed integer not null default 0,
  recommendations_created integer not null default 0,
  results jsonb not null default '[]'::jsonb,
  error text,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index family_competitor_snapshots_source_fetched_idx
  on public.family_competitor_snapshots(source_id, fetched_at desc);
create index family_competitor_research_runs_started_idx
  on public.family_competitor_research_runs(started_at desc);

alter table public.family_competitor_sources enable row level security;
alter table public.family_competitor_snapshots enable row level security;
alter table public.family_competitor_research_runs enable row level security;
revoke all on table public.family_competitor_sources, public.family_competitor_snapshots, public.family_competitor_research_runs from public, anon, authenticated;
grant select, insert, update, delete on table public.family_competitor_sources, public.family_competitor_snapshots, public.family_competitor_research_runs to service_role;

drop trigger if exists family_competitor_sources_touch_updated_at on public.family_competitor_sources;
create trigger family_competitor_sources_touch_updated_at before update on public.family_competitor_sources
for each row execute function automation.touch_updated_at();



create table public.advertising_campaign_controls (
  id uuid primary key default gen_random_uuid(),
  marketing_asset_draft_id uuid references public.marketing_asset_drafts(id) on delete set null,
  recommendation_id uuid references public.marketing_recommendations(id) on delete set null,
  platform text not null check (platform in ('google_ads', 'meta_ads')),
  name text not null,
  external_campaign_id text not null,
  external_budget_id text,
  status text not null default 'paused' check (status in ('ready', 'active', 'paused', 'error', 'archived')),
  daily_budget_cents integer not null check (daily_budget_cents between 100 and 100000),
  hard_daily_cap_cents integer not null check (hard_daily_cap_cents between daily_budget_cents and 100000),
  currency text not null default 'USD' check (currency = 'USD'),
  time_zone text not null default 'America/New_York' check (time_zone = 'America/New_York'),
  write_enabled boolean not null default false,
  auto_pause_at timestamptz,
  spend_date date,
  today_spend_cents integer not null default 0 check (today_spend_cents >= 0),
  last_command_at timestamptz,
  last_command_by text,
  provider_updated_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, external_campaign_id)
);

create index advertising_campaign_controls_status_idx
  on public.advertising_campaign_controls(status, auto_pause_at);

alter table public.advertising_campaign_controls enable row level security;
revoke all on table public.advertising_campaign_controls from public, anon, authenticated;
grant select, insert, update, delete on table public.advertising_campaign_controls to service_role;

drop trigger if exists advertising_campaign_controls_touch_updated_at on public.advertising_campaign_controls;
create trigger advertising_campaign_controls_touch_updated_at before update on public.advertising_campaign_controls
for each row execute function automation.touch_updated_at();

create table public.advertising_control_requests (
  id uuid primary key default gen_random_uuid(),
  campaign_control_id uuid not null references public.advertising_campaign_controls(id) on delete restrict,
  receipt_id uuid not null unique references public.eddie_action_receipts(id) on delete restrict,
  requested_status text not null check (requested_status in ('active', 'paused')),
  requested_by text not null,
  daily_budget_cents integer not null check (daily_budget_cents between 100 and 100000),
  hard_daily_cap_cents integer not null check (hard_daily_cap_cents between daily_budget_cents and 100000),
  auto_pause_at timestamptz,
  status text not null default 'processing' check (status in ('processing', 'completed', 'failed')),
  provider_result jsonb,
  error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index advertising_control_requests_campaign_idx
  on public.advertising_control_requests(campaign_control_id, created_at desc);

alter table public.advertising_control_requests enable row level security;
revoke all on table public.advertising_control_requests from public, anon, authenticated;
grant select, insert, update on table public.advertising_control_requests to service_role;

alter table public.system_config
  add column if not exists advertising_master_enabled boolean not null default false,
  add column if not exists advertising_safety_monitor_enabled boolean not null default false,
  add column if not exists google_ads_write_enabled boolean not null default false,
  add column if not exists meta_ads_write_enabled boolean not null default false,
  add column if not exists google_ads_daily_cap_cents integer not null default 1500 check (google_ads_daily_cap_cents between 100 and 100000),
  add column if not exists meta_ads_daily_cap_cents integer not null default 1000 check (meta_ads_daily_cap_cents between 100 and 100000);



create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('linkedin', 'instagram', 'facebook', 'x', 'reddit')),
  account_name text not null,
  account_type text not null default 'company_page'
    check (account_type in ('company_page', 'professional_profile', 'personal_profile', 'community', 'group')),
  destination text,
  provider_id text,
  credentials jsonb not null default '{}'::jsonb,
  requires_manual_post boolean not null default false,
  write_enabled boolean not null default false,
  status text not null default 'disconnected'
    check (status in ('disconnected', 'connected', 'error', 'revoked')),
  authorized_by text,
  last_error text,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index social_accounts_platform_idx on public.social_accounts(platform, write_enabled);
create index social_accounts_status_idx on public.social_accounts(status, platform);

alter table public.social_accounts enable row level security;
revoke all on table public.social_accounts from public, anon, authenticated;
grant select, insert, update, delete on table public.social_accounts to service_role;

drop trigger if exists social_accounts_touch_updated_at on public.social_accounts;
create trigger social_accounts_touch_updated_at before update on public.social_accounts
for each row execute function automation.touch_updated_at();

--------------------------------------------------------------------------------
-- 2. Widen distribution_items into the Social Desk --------------------------
--------------------------------------------------------------------------------

alter table public.distribution_items drop constraint if exists distribution_items_channel_check;
alter table public.distribution_items add constraint distribution_items_channel_check
  check (channel in ('linkedin', 'instagram', 'facebook', 'x', 'reddit', 'newsletter', 'partner', 'community'));

alter table public.distribution_items drop constraint if exists distribution_items_status_check;
alter table public.distribution_items add constraint distribution_items_status_check
  check (status in ('draft', 'approved', 'scheduled', 'published', 'rejected', 'archived', 'proposed', 'publish_failed', 'paused'));

alter table public.distribution_items
  add column if not exists format text not null default 'text'
    check (format in ('text', 'image', 'multi_image', 'document', 'video', 'reel', 'comment')),
  add column if not exists content_objective text
    check (content_objective in ('awareness', 'consideration', 'conversion', 'engagement', 'follow_up')),
  add column if not exists funnel_stage text,
  add column if not exists hook text,
  add column if not exists cta text,
  add column if not exists caption text,
  add column if not exists media jsonb not null default '[]'::jsonb,
  add column if not exists destination text,
  add column if not exists platform_account_id uuid references public.social_accounts(id) on delete set null,
  add column if not exists provider_post_id text,
  add column if not exists publish_mode text not null default 'now'
    check (publish_mode in ('now', 'scheduled')),
  add column if not exists requires_manual_post boolean not null default false,
  add column if not exists published_by text,
  add column if not exists approved_by text,
  add column if not exists approved_fingerprint text,
  add column if not exists scheduled_fingerprint text,
  add column if not exists approved_at timestamptz,
  add column if not exists revision integer not null default 0,
  add column if not exists source_evidence jsonb not null default '{}'::jsonb,
  add column if not exists voice_sources jsonb not null default '[]'::jsonb,
  add column if not exists last_error text;

-- New columns used only for social items are nullable; the legacy queue still
-- inserts body_text, so keep a safe default for any future code path.
alter table public.distribution_items alter column body_text set default '';

create index distribution_items_account_idx on public.distribution_items(platform_account_id, status);
create index distribution_items_provider_idx on public.distribution_items(provider_post_id);

--------------------------------------------------------------------------------
-- 3. Immutable per-item event history ----------------------------------------
--------------------------------------------------------------------------------

create table public.distribution_item_events (
  id uuid primary key default gen_random_uuid(),
  distribution_item_id uuid not null references public.distribution_items(id) on delete cascade,
  action text not null check (action in (
    'created', 'revised', 'approved', 'rejected', 'scheduled', 'rescheduled',
    'published', 'publish_failed', 'paused', 'resumed', 'archived', 'plan_promoted'
  )),
  status_before text,
  status_after text,
  actor text,
  decision jsonb not null default '{}'::jsonb,
  fingerprint text,
  receipt_id text,
  error text,
  created_at timestamptz not null default now()
);

create index distribution_item_events_item_idx on public.distribution_item_events(distribution_item_id, created_at desc);

alter table public.distribution_item_events enable row level security;
revoke all on table public.distribution_item_events from public, anon, authenticated;
grant select, insert, update on table public.distribution_item_events to service_role;

--------------------------------------------------------------------------------
-- 4. Publishing log (one 'started' run per item at a time) -------------------
--------------------------------------------------------------------------------

create table public.distribution_publishing_log (
  id uuid primary key default gen_random_uuid(),
  distribution_item_id uuid not null references public.distribution_items(id) on delete cascade,
  status text not null check (status in ('started', 'completed', 'failed')),
  trigger text not null default 'office' check (trigger in ('office', 'eddie')),
  provider_post_id text,
  provider_url text,
  attempt integer not null default 1,
  error text,
  result jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- Only one in-flight publish attempt per item, so a double-click or a retry
-- racing another request can never start a second provider call.
create unique index distribution_publishing_log_started_uniq
  on public.distribution_publishing_log(distribution_item_id) where status = 'started';
create index distribution_publishing_log_item_idx
  on public.distribution_publishing_log(distribution_item_id, created_at desc);

alter table public.distribution_publishing_log enable row level security;
revoke all on table public.distribution_publishing_log from public, anon, authenticated;
grant select, insert, update on table public.distribution_publishing_log to service_role;

--------------------------------------------------------------------------------
-- 5. Master + per-platform switches (all default off) ------------------------
--------------------------------------------------------------------------------

alter table public.system_config
  add column if not exists social_master_enabled boolean not null default false,
  add column if not exists linkedin_write_enabled boolean not null default false,
  add column if not exists instagram_write_enabled boolean not null default false,
  add column if not exists facebook_write_enabled boolean not null default false,
  add column if not exists x_write_enabled boolean not null default false;

--------------------------------------------------------------------------------
-- 6. Private media bucket -----------------------------------------------------
--------------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('distribution-media', 'distribution-media', false)
on conflict (id) do nothing;

--------------------------------------------------------------------------------
-- 7. Approved voice library (seeded from TEAMTASTIC_OUTREACH_VOICE.md) -------
--------------------------------------------------------------------------------

create table public.social_voice_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'signature', 'opener', 'phrase', 'rule', 'avoid', 'fact', 'needs_evidence'
  )),
  body text not null,
  source text not null,
  source_ref text,
  tags jsonb not null default '[]'::jsonb,
  enabled boolean not null default true,
  approved_by text,
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create index social_voice_entries_kind_idx on public.social_voice_entries(enabled, kind);

alter table public.social_voice_entries enable row level security;
revoke all on table public.social_voice_entries from public, anon, authenticated;
grant select, insert, update, delete on table public.social_voice_entries to service_role;



alter table public.social_voice_entries
  add column if not exists label text,
  add column if not exists examples jsonb not null default '[]'::jsonb,
  add column if not exists sort_order integer not null default 0;

create index if not exists social_voice_entries_sort_idx
  on public.social_voice_entries(enabled, kind, sort_order);

-- The morning generator proposes drafts only (nothing publishes on its own),
-- but it remains off until reviewed activation. Every
-- publish switch elsewhere still defaults to off.
alter table public.system_config
  add column if not exists social_generator_enabled boolean not null default false;

-- One row per Eastern business date is the generator's idempotency lock.
-- Vercel may retry a Cron invocation, and our daylight-saving-safe schedule
-- intentionally reaches the route twice; neither case may create extra drafts.
create table if not exists public.social_generation_runs (
  id uuid primary key default gen_random_uuid(),
  generation_date date not null unique,
  status text not null default 'running'
    check (status in ('running', 'completed', 'failed')),
  trigger text not null default 'office'
    check (trigger in ('office', 'vercel_cron')),
  created_count integer not null default 0 check (created_count >= 0),
  batch_id uuid,
  result jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists social_generation_runs_status_idx
  on public.social_generation_runs(status, generation_date desc);

alter table public.social_generation_runs enable row level security;
revoke all on table public.social_generation_runs from public, anon, authenticated;
grant select, insert, update, delete on table public.social_generation_runs to service_role;

drop trigger if exists social_generation_runs_touch_updated_at on public.social_generation_runs;
create trigger social_generation_runs_touch_updated_at before update on public.social_generation_runs
for each row execute function automation.touch_updated_at();



-- Social desk measurement -------------------------------------------------
-- Roll up first-party funnel events into lifetime per-item counts so the
-- desk can show clicks + leads against what was actually posted.

alter table public.distribution_items add column if not exists engaged integer not null default 0 check (engaged >= 0);

create table if not exists public.social_measurement_snapshots (
  id uuid primary key default gen_random_uuid(),
  snapshot_date date not null,
  item_id uuid not null references public.distribution_items(id) on delete cascade,
  platform text not null,
  content_key text not null,
  visitors integer not null default 0 check (visitors >= 0),
  engaged integer not null default 0 check (engaged >= 0),
  leads integer not null default 0 check (leads >= 0),
  created_at timestamptz not null default now()
);
create unique index if not exists social_measurement_snapshots_item_date_idx on public.social_measurement_snapshots(item_id, snapshot_date);
create index if not exists social_measurement_snapshots_date_idx on public.social_measurement_snapshots(snapshot_date desc);

alter table public.social_measurement_snapshots enable row level security;
revoke all on table public.social_measurement_snapshots from public, anon, authenticated;
grant select, insert, update, delete on table public.social_measurement_snapshots to service_role;

create or replace function automation.refresh_social_measurement(p_date date default current_date)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  snapshot_count integer := 0;
  item_count integer := 0;
begin
  delete from public.social_measurement_snapshots s
  using public.distribution_items d
  where s.item_id = d.id and s.snapshot_date = p_date;

  -- Match funnel events to posts via the tracked link pieces the post carries
  -- (utm_content + utm_source + utm_campaign), so legacy holiday_YYYY_MM and
  -- the newer social_YYYY_MM campaigns never cross-attribute.
  insert into public.social_measurement_snapshots(snapshot_date, item_id, platform, content_key, visitors, engaged, leads)
  select
    p_date,
    d.id,
    d.utm_source,
    d.utm_content,
    count(distinct f.session_id) filter (where f.event_name = 'landing_page_viewed')::int,
    count(distinct f.session_id) filter (where f.event_name = 'page_engaged')::int,
    count(distinct f.session_id) filter (where f.event_name = 'lead_captured')::int
  from public.distribution_items d
  left join public.funnel_events f
    on f.utm_content = d.utm_content
   and f.utm_source = d.utm_source
   and f.utm_campaign = d.utm_campaign
   and f.occurred_at::date = p_date
  where d.utm_content is not null
  group by d.id;
  get diagnostics snapshot_count = row_count;

  -- Lifetime counters are recomputed from every stored snapshot so refreshing
  -- an earlier date retroactively repairs totals too.
  update public.distribution_items d
  set visitors = coalesce(agg.visitors, 0),
      leads = coalesce(agg.leads, 0),
      engaged = coalesce(agg.engaged, 0)
  from (
    select item_id, sum(visitors)::int visitors, sum(leads)::int leads, sum(engaged)::int engaged
    from public.social_measurement_snapshots
    group by item_id
  ) agg
  where agg.item_id = d.id;
  get diagnostics item_count = row_count;

  return jsonb_build_object('date', p_date, 'snapshots', snapshot_count, 'items_updated', item_count);
end;
$$;

-- Office calls PostgREST's public RPC surface. Keep the implementation in the
-- private automation schema and expose only this service-role wrapper.
create or replace function public.refresh_social_measurement(p_date date default current_date)
returns jsonb language sql security invoker set search_path=''
as $$select automation.refresh_social_measurement(p_date);$$;

revoke all on function public.refresh_social_measurement(date) from public, anon, authenticated;
grant execute on function public.refresh_social_measurement(date) to service_role;
revoke all on function automation.refresh_social_measurement(date) from public, anon, authenticated;


grant execute on function automation.refresh_social_measurement(date) to service_role;


-- Social video rendering queue --------------------------------------------
-- A render job turns a video post's script + shot list into usable media.
-- The actual renderer is a pluggable engine (see RENDERER in video-render.js);
-- this migration only provides the queue, RLS, and the history events that a
-- completed render records on the post.

create table if not exists public.social_video_renders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.distribution_items(id) on delete cascade,
  script text not null,
  shot_list jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'rendering', 'done', 'failed', 'canceled')),
  renderer text not null default 'none',
  media jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
-- One job in flight per post at a time; retries resubmit only after the
-- previous job is canceled or finished.
create unique index if not exists social_video_renders_active_item_idx
  on public.social_video_renders(item_id) where status in ('pending', 'rendering');
create index if not exists social_video_renders_status_idx
  on public.social_video_renders(status, created_at desc);

alter table public.social_video_renders enable row level security;
revoke all on table public.social_video_renders from public, anon, authenticated;
grant select, insert, update, delete on table public.social_video_renders to service_role;

drop trigger if exists social_video_renders_touch_updated_at on public.social_video_renders;
create trigger social_video_renders_touch_updated_at before update on public.social_video_renders
for each row execute function automation.touch_updated_at();

-- History events for renders.
alter table public.distribution_item_events
  drop constraint if exists distribution_item_events_action_check,
  add constraint distribution_item_events_action_check check (action in (
    'created', 'revised', 'approved', 'rejected', 'scheduled', 'rescheduled',
    'published', 'publish_failed', 'paused', 'resumed', 'archived', 'plan_promoted',
    'rendered', 'render_failed'
  ));


-- Daily autopilot: a dedicated switch plus the global master switch gate the loop that prepares
-- (never publishes) the desk each morning. autopilot_runs records each loop
-- attempt so the cron stays idempotent across the two daylight-saving calls.

alter table public.system_config
  add column if not exists desk_autopilot_enabled boolean not null default false;

create table public.autopilot_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('office', 'vercel_cron')),
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  generation_date date not null,
  steps jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index autopilot_runs_active_date_idx
  on public.autopilot_runs(generation_date) where status in ('running', 'completed');
create index autopilot_runs_recent_idx on public.autopilot_runs(started_at desc);

alter table public.autopilot_runs enable row level security;
revoke all on table public.autopilot_runs from public, anon, authenticated;
grant select, insert, update, delete on table public.autopilot_runs to service_role;

create trigger autopilot_runs_touch_updated_at
  before update on public.autopilot_runs
  for each row execute function automation.touch_updated_at();
