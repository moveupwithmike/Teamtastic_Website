create table public.eddie_campaigns (
  id uuid primary key default gen_random_uuid(),
  offer text not null check (char_length(offer) between 10 and 1200),
  landing_path text not null check (landing_path ~ '^/[a-z0-9/-]+$'),
  signal_id uuid not null references public.organic_opportunities(id) on delete restrict,
  signal_url text not null,
  signal_summary text not null,
  assets jsonb not null check (jsonb_typeof(assets) = 'object'),
  created_by text not null,
  created_at timestamptz not null default now(),
  approved_by text,
  approved_at timestamptz,
  check ((approved_at is null) = (approved_by is null))
);

alter table public.eddie_campaigns enable row level security;
revoke all on public.eddie_campaigns from public, anon, authenticated;
grant select, insert on public.eddie_campaigns to service_role;
grant update (assets, approved_by, approved_at) on public.eddie_campaigns to service_role;

create index eddie_campaigns_recent_idx on public.eddie_campaigns (created_at desc);
create index eddie_campaigns_signal_idx on public.eddie_campaigns (signal_id);
create index eddie_campaign_leads_idx on public.leads (utm_campaign, utm_content)
  where starts_with(utm_campaign, 'eddie_');

-- Older deployments do not have the Website refund ledger yet.
create function public.eddie_campaign_refunded_cents(p_stripe_event_id uuid, p_currency text)
returns bigint language plpgsql stable security invoker set search_path = ''
as $$
declare
  refunded bigint;
begin
  if to_regclass('public.refunds') is null then return 0; end if;
  execute 'select coalesce(sum(amount_cents), 0) from public.refunds
    where stripe_event_id = $1 and status = ''succeeded'' and currency = $2'
    into refunded using p_stripe_event_id, p_currency;
  return refunded;
end;
$$;

revoke all on function public.eddie_campaign_refunded_cents(uuid, text) from public, anon, authenticated;
grant execute on function public.eddie_campaign_refunded_cents(uuid, text) to service_role;

create or replace function public.get_eddie_campaign_results(p_campaign_id uuid)
returns table (asset text, inquiries bigint, booked_calls bigint, paid_checkouts bigint, refunds_verified boolean)
language sql stable security invoker set search_path = ''
as $$
  with links(asset, source, medium) as (
    values ('linkedin', 'linkedin', 'social'), ('video', 'linkedin', 'social'),
           ('ad_a', 'linkedin', 'paid_social'), ('ad_b', 'linkedin', 'paid_social'),
           ('email', 'eddie', 'email')
  ), campaign_leads as (
    select l.id, l.utm_content, l.utm_source, l.utm_medium, l.created_at
    from public.eddie_campaigns c
    join public.leads l on l.utm_campaign = 'eddie_' || c.id::text
      and l.created_at >= c.approved_at
    where c.id = p_campaign_id and c.approved_at is not null
      and starts_with(l.utm_campaign, 'eddie_')
      and coalesce(l.context->>'synthetic_test', 'false') <> 'true'
  )
  select links.asset, count(l.id),
    count(l.id) filter (where exists (
      select 1 from public.bookings b where b.lead_id = l.id
        and b.status in ('confirmed','completed') and b.confirmed_at >= l.created_at
        and coalesce(b.context->>'synthetic_test', 'false') <> 'true'
    )),
    count(l.id) filter (where exists (
      select 1 from public.stripe_events s where s.lead_id = l.id
        and s.product_key = 'hosted_event_deposit'
        and s.payment_status = 'paid' and s.matched
        and starts_with(s.stripe_session_id, 'cs_live_')
        and s.paid_at >= l.created_at and s.amount_total > 0
        and s.amount_total > public.eddie_campaign_refunded_cents(s.id, s.currency)
    )),
    to_regclass('public.refunds') is not null
  from links
  left join campaign_leads l on l.utm_content = links.asset
    and l.utm_source = links.source and l.utm_medium = links.medium
  group by links.asset;
$$;

revoke all on function public.get_eddie_campaign_results(uuid) from public, anon, authenticated;
grant execute on function public.get_eddie_campaign_results(uuid) to service_role;
