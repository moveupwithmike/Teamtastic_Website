create role anon;
create role authenticated;
create role service_role;
create table public.bookings (
  id uuid, prospect_id uuid, lead_id uuid, status text, source text, context jsonb, created_at timestamptz
);
create table public.campaign_ad_spend (
  id uuid, spend_date date, utm_source text, utm_medium text, utm_campaign text, landing_page text, spend_cents int4, currency text, created_at timestamptz
);
create table public.deal_payments (
  id uuid, deal_id uuid, stripe_event_id uuid, amount numeric, currency text, payment_kind text, paid_at timestamptz, created_at timestamptz
);
create table public.deals (
  id uuid, prospect_id uuid, primary_booking_id uuid, client_id uuid, title text, stage text, outcome text, currency text, next_action text, next_action_due_at timestamptz, won_at timestamptz, source text, created_at timestamptz, call_outcome text, call_completed_at timestamptz
);
create table public.funnel_events (
  id int8, session_id uuid, submission_id uuid, event_name text, landing_page text, utm_source text, utm_medium text, utm_campaign text, occurred_at timestamptz, created_at timestamptz
);
create table public.lead_score_history (
  id int8, lead_id uuid
);
create table public.leads (
  id uuid, status text, lead_score int4, created_at timestamptz, submission_id uuid, landing_page text, utm_source text, utm_medium text, utm_campaign text, context jsonb, prospect_id uuid, lead_score_override int4, lead_score_override_reason text, lead_score_overridden_by text, lead_score_overridden_at timestamptz, audience_type text
);
create table public.messages (
  id uuid, prospect_id uuid, status text, classification text, created_at timestamptz
);
create table public.outreach_drafts (
  id uuid, prospect_id uuid, status text, created_at timestamptz
);
create table public.production_record_classification_status (
  record_type text, record_id uuid, classification text, classified_at timestamptz
);
create table public.proposals (
  id uuid, deal_id uuid, prospect_id uuid, currency text, status text, created_at timestamptz
);
create table public.prospects (
  id uuid, source text, status text, created_at timestamptz, audience_type text
);
create table public.sales_response_drafts (
  id uuid, lead_id uuid, prospect_id uuid, deal_id uuid, status text, created_at timestamptz
);
create table public.stripe_events (
  id uuid, stripe_event_id text, stripe_session_id text, lead_id uuid, submission_id uuid, currency text, payment_status text, paid_at timestamptz, created_at timestamptz, payment_kind text, stripe_payment_intent_id text, livemode bool
);
create table public.system_config (
  id bool, sales_reporting_since timestamptz
);
create table public.tasks (
  id uuid, prospect_id uuid, client_id uuid, title text, description text, status text, priority text, due_at timestamptz, source text, created_at timestamptz
);
create function public.normalize_campaign_value(text,text) returns text language sql as $$select coalesce($2,'direct')$$;
create function public.website_roi_page_key(text) returns text language sql as $$select coalesce($1,'Direct / unknown')$$;
create function public.score_event_lead(uuid) returns jsonb language sql as $$select '{}'::jsonb$$;
