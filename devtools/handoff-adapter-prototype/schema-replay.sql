-- Isolated fictional replay only. Captured schema metadata; no live records.
create schema auth; create schema automation; create schema private;CREATE OR REPLACE FUNCTION private.normalize_company_name(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when p_name is null then null else
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(btrim(coalesce(p_name, ''))),
          '[^a-zA-Z0-9]+', ' ', 'g'),
          '\s+', ' ', 'g'),
      '^ | $', '', 'g')
  end
$function$
; create extension "uuid-ossp" with schema public;
create type "public"."event_status" as enum ('lobby','active','completed','scheduled','cancelled','draft','paused');
create type "public"."host_liveness_status" as enum ('connected','stale','disconnected','takeover_pending');
create table "auth"."users"("instance_id" uuid,
"id" uuid not null,
"aud" character varying(255),
"role" character varying(255),
"email" character varying(255),
"encrypted_password" character varying(255),
"email_confirmed_at" timestamp with time zone,
"invited_at" timestamp with time zone,
"confirmation_token" character varying(255),
"confirmation_sent_at" timestamp with time zone,
"recovery_token" character varying(255),
"recovery_sent_at" timestamp with time zone,
"email_change_token_new" character varying(255),
"email_change" character varying(255),
"email_change_sent_at" timestamp with time zone,
"last_sign_in_at" timestamp with time zone,
"raw_app_meta_data" jsonb,
"raw_user_meta_data" jsonb,
"is_super_admin" boolean,
"created_at" timestamp with time zone,
"updated_at" timestamp with time zone,
"phone" text default NULL::character varying,
"phone_confirmed_at" timestamp with time zone,
"phone_change" text default ''::character varying,
"phone_change_token" character varying(255) default ''::character varying,
"phone_change_sent_at" timestamp with time zone,
"confirmed_at" timestamp with time zone generated always as (LEAST(email_confirmed_at, phone_confirmed_at)) stored,
"email_change_token_current" character varying(255) default ''::character varying,
"email_change_confirm_status" smallint default 0,
"banned_until" timestamp with time zone,
"reauthentication_token" character varying(255) default ''::character varying,
"reauthentication_sent_at" timestamp with time zone,
"is_sso_user" boolean default false not null,
"deleted_at" timestamp with time zone,
"is_anonymous" boolean default false not null);
create table "public"."agent_log"("id" bigint generated always as identity not null,
"agent_name" text not null,
"run_id" uuid default gen_random_uuid() not null,
"action" text not null,
"outcome" text not null,
"prospect_id" uuid,
"message_id" uuid,
"decision" jsonb default '{}'::jsonb not null,
"error" text,
"created_at" timestamp with time zone default now() not null);
create table "public"."booking_types"("id" uuid default gen_random_uuid() not null,
"slug" text not null,
"name" text not null,
"description" text,
"duration_minutes" integer not null,
"buffer_before_minutes" integer default 0 not null,
"buffer_after_minutes" integer default 0 not null,
"zoom_enabled" boolean default true not null,
"active" boolean default true not null,
"sort_order" integer default 0 not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."bookings"("id" uuid default gen_random_uuid() not null,
"booking_type_id" uuid not null,
"prospect_id" uuid not null,
"lead_id" uuid,
"name" text not null,
"email" text not null,
"email_normalized" text generated always as (lower(TRIM(BOTH FROM email))) stored,
"company" text,
"visitor_timezone" text not null,
"starts_at" timestamp with time zone not null,
"ends_at" timestamp with time zone not null,
"blocked_starts_at" timestamp with time zone not null,
"blocked_ends_at" timestamp with time zone not null,
"status" text default 'held'::text not null,
"hold_expires_at" timestamp with time zone,
"manage_token_hash" text not null,
"google_event_id" text,
"zoom_meeting_id" text,
"zoom_join_url" text,
"zoom_start_url_ciphertext" text,
"source" text,
"context" jsonb default '{}'::jsonb not null,
"confirmed_at" timestamp with time zone,
"cancelled_at" timestamp with time zone,
"cancellation_reason" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"reminder_24h_sent_at" timestamp with time zone,
"reminder_1h_sent_at" timestamp with time zone,
"rescheduled_at" timestamp with time zone,
"rescheduled_from_id" uuid,
"rescheduled_to_id" uuid,
"no_show_followup_sent_at" timestamp with time zone);
create table "public"."client_contacts"("id" uuid default gen_random_uuid() not null,
"client_id" uuid not null,
"user_id" uuid,
"name" text not null,
"email" text not null,
"phone" text,
"portal_role" text default 'viewer'::text not null,
"invited_at" timestamp with time zone,
"accepted_at" timestamp with time zone,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"portal_invite_status" text default 'not_sent'::text not null,
"portal_invite_attempts" integer default 0 not null,
"portal_invite_message_id" text,
"portal_invite_error" text);
create table "public"."clients"("id" uuid default gen_random_uuid() not null,
"name" text not null,
"logo_url" text,
"created_at" timestamp with time zone default now(),
"email" text,
"ai_tier" text default 'free'::text not null,
"ai_credits_used" integer default 0 not null,
"ai_credits_limit" integer default 5,
"co_branding_enabled" boolean default false,
"question_banks_enabled" boolean default false,
"custom_templates_enabled" boolean default false,
"custom_branding_enabled" boolean default false,
"data_isolation_enabled" boolean default true,
"custom_roles_enabled" boolean default false,
"white_label_enabled" boolean default false,
"api_access_enabled" boolean default false,
"advanced_analytics_enabled" boolean default false,
"branding_config" jsonb default '{}'::jsonb,
"subscription_tier" text default 'free'::text,
"subscription_expires" timestamp with time zone,
"max_games_per_month" integer default 5,
"max_players_per_game" integer default 10,
"storage_quota_gb" integer default 1,
"status" text default 'active'::text,
"notes" text,
"primary_contact_name" text,
"primary_contact_email" text,
"primary_contact_phone" text,
"billing_email" text,
"company_size" text,
"industry" text,
"company_id" uuid,
"primary_prospect_id" uuid,
"lifetime_value" numeric(12,2) default 0 not null,
"first_closed_at" timestamp with time zone,
"metadata" jsonb default '{}'::jsonb not null,
"updated_at" timestamp with time zone default now() not null,
"normalized_name" text,
"domain" text,
"account_owner_id" uuid,
"source" text,
"dedupe_status" text default 'unreviewed'::text);
create table "public"."companies"("id" uuid default gen_random_uuid() not null,
"name" text not null,
"domain" text,
"website_url" text,
"industry" text,
"employee_count" integer,
"headquarters" text,
"linkedin_url" text,
"lifecycle_stage" text default 'prospect'::text not null,
"source" text,
"metadata" jsonb default '{}'::jsonb not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."deals"("id" uuid default gen_random_uuid() not null,
"prospect_id" uuid,
"company_id" uuid,
"primary_booking_id" uuid,
"client_id" uuid,
"event_id" uuid,
"title" text not null,
"stage" text default 'new_lead'::text not null,
"outcome" text default 'open'::text not null,
"expected_value" numeric(12,2),
"currency" text default 'usd'::text not null,
"next_action" text,
"next_action_due_at" timestamp with time zone,
"decision_date" date,
"won_at" timestamp with time zone,
"lost_at" timestamp with time zone,
"lost_reason" text,
"stage_source" text default 'manual'::text not null,
"stage_source_id" text,
"source" text default 'crm'::text not null,
"metadata" jsonb default '{}'::jsonb not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"call_outcome" text,
"call_completed_at" timestamp with time zone,
"package_name" text,
"budget_amount" numeric(12,2),
"call_notes" text,
"amount_refunded" numeric(12,2) default 0 not null,
"refund_status" text default 'none'::text not null,
"cancelled_at" timestamp with time zone,
"cancellation_reason" text,
"no_show" boolean default false not null,
"refund_eligible_percent" integer,
"refund_eligible_amount" numeric(12,2));
create table "public"."eddie_campaigns"("id" uuid default gen_random_uuid() not null,
"offer" text not null,
"landing_path" text not null,
"signal_id" uuid,
"signal_url" text,
"signal_summary" text,
"assets" jsonb not null,
"created_by" text not null,
"created_at" timestamp with time zone default now() not null,
"approved_by" text,
"approved_at" timestamp with time zone,
"name" text default 'Teamtastic campaign'::text not null,
"research_status" text default 'paused'::text not null,
"targeting" jsonb default '{"titles": ["people operations", "human resources", "employee experience", "executive assistant", "office manager", "chief of staff"], "locations": ["United States"], "seniorities": ["manager", "director", "head", "vp", "c_suite"], "employee_max": 250, "employee_min": 25}'::jsonb not null,
"candidate_limit" integer default 30 not null,
"enrichment_limit" integer default 25 not null,
"discovery_page" integer default 1 not null,
"research_started_at" timestamp with time zone,
"goal" text default 'Qualified conversations for hosted team events'::text not null,
"settings_version" integer default 1 not null,
"settings_updated_at" timestamp with time zone default now() not null,
"discovery_page_size" integer);
create table "public"."email_send_counters"("send_date" date not null,
"message_type" text not null,
"reserved_count" integer default 0 not null,
"sent_count" integer default 0 not null,
"failed_count" integer default 0 not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."event_experience_proposals"("id" uuid default gen_random_uuid() not null,
"event_id" uuid not null,
"version" integer not null,
"status" text default 'pending'::text not null,
"lineup" jsonb default '[]'::jsonb not null,
"admin_notes" text,
"client_response" text,
"proposed_by" uuid,
"responded_by" uuid,
"proposed_at" timestamp with time zone default now() not null,
"responded_at" timestamp with time zone,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."events"("id" uuid default uuid_generate_v4() not null,
"host_id" uuid,
"host_code" text not null,
"status" event_status default 'lobby'::event_status,
"current_round_id" uuid,
"created_at" timestamp with time zone default timezone('utc'::text, now()) not null,
"client_id" uuid,
"title" text,
"mode" text default 'individual'::text,
"team_formation_mode" text default 'manual'::text,
"event_type" text default 'trivia'::text,
"escape_room_type" text,
"host_welcome_message" text,
"target_completion_time" integer default 30,
"scheduled_start_time" timestamp with time zone,
"settings" jsonb default '{}'::jsonb,
"emails_sent_confirmation" boolean default false,
"emails_sent_one_week" boolean default false,
"emails_sent_one_day" boolean default false,
"emails_sent_one_hour" boolean default false,
"emails_sent_post_game" boolean default false,
"emails_sent_no_show" boolean default false,
"contact_email" text,
"hms_room_id" text,
"code" text,
"support_code" text,
"cohost_code" text,
"spectator_code" text,
"hms_staging_room_id" text,
"round_screenshots" jsonb default '[]'::jsonb,
"engagement_moments" jsonb default '[]'::jsonb,
"value" numeric(12,2),
"attendee_count" integer,
"lifecycle_metadata" jsonb default '{}'::jsonb not null,
"updated_at" timestamp with time zone default now() not null,
"current_experience_proposal_id" uuid,
"experience_lineup_locked" boolean default false not null,
"host_heartbeat_at" timestamp with time zone,
"host_liveness" host_liveness_status default 'connected'::host_liveness_status,
"host_disconnect_detected_at" timestamp with time zone,
"previous_host_id" uuid,
"lifecycle_version" bigint default 1 not null,
"event_timezone" text default 'America/New_York'::text not null,
"published_at" timestamp with time zone,
"lobby_opened_at" timestamp with time zone,
"started_at" timestamp with time zone,
"paused_at" timestamp with time zone,
"completed_at" timestamp with time zone,
"cancelled_at" timestamp with time zone,
"archived_at" timestamp with time zone,
"archived_by" uuid,
"draft_owner_id" uuid,
"delivery_channel" text default 'zoom_broadcast'::text not null,
"cancellation_reason" text,
"no_show_at" timestamp with time zone,
"no_show_marked_by" text);
create table "public"."final_production_certifications"("id" uuid default gen_random_uuid() not null,
"status" text default 'running'::text not null,
"started_at" timestamp with time zone default now() not null,
"observation_ends_at" timestamp with time zone default (now() + '24:00:00'::interval) not null,
"completed_at" timestamp with time zone,
"started_by" text not null,
"signed_off_by" text,
"signed_off_at" timestamp with time zone,
"preflight_evidence" jsonb default '{}'::jsonb not null,
"latest_checks" jsonb default '[]'::jsonb not null,
"known_limitations" jsonb default '[]'::jsonb not null,
"pilot_lead_id" uuid,
"pilot_client_id" uuid,
"pilot_portal_invitation_id" uuid,
"failure_reason" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."leads"("id" uuid default gen_random_uuid() not null,
"name" text not null,
"email" text not null,
"company" text,
"team_size" text,
"vibe" text,
"occasion" text,
"status" text default 'new'::text,
"lead_score" integer default 0,
"nurture_stage" integer default 0,
"last_nurtured_at" timestamp with time zone default timezone('utc'::text, now()) not null,
"unsubscribed" boolean default false,
"created_at" timestamp with time zone default timezone('utc'::text, now()) not null,
"updated_at" timestamp with time zone default timezone('utc'::text, now()) not null,
"lead_source" text default 'website'::text,
"message" text,
"submission_id" uuid not null,
"email_normalized" text not null,
"phone" text,
"recommendation_key" text,
"landing_page" text,
"referrer" text,
"utm_source" text,
"utm_medium" text,
"utm_campaign" text,
"utm_content" text,
"utm_term" text,
"context" jsonb default '{}'::jsonb not null,
"prospect_id" uuid,
"preferred_event_date" date,
"alternate_event_date" date,
"event_timezone" text,
"preferred_time" text,
"budget_range" text,
"package_interest" text,
"decision_timeline" text,
"lead_score_reasons" jsonb default '[]'::jsonb not null,
"lead_score_version" text,
"lead_score_override" integer,
"lead_score_override_reason" text,
"lead_score_overridden_by" text,
"lead_score_overridden_at" timestamp with time zone,
"lead_scored_at" timestamp with time zone,
"audience_type" text default 'corporate'::text not null,
"group_name" text);
create table "public"."marketing_email_attempts"("id" uuid default gen_random_uuid() not null,
"idempotency_key" text not null,
"kind" text not null,
"source_id" uuid not null,
"step_type" text,
"prospect_id" uuid,
"message" jsonb not null,
"status" text default 'pending'::text not null,
"provider_message_id" text,
"accepted_at" timestamp with time zone,
"last_error" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."messages"("id" uuid default gen_random_uuid() not null,
"prospect_id" uuid,
"sequence_enrollment_id" uuid,
"direction" text not null,
"channel" text default 'email'::text not null,
"message_type" text default 'manual'::text not null,
"provider" text,
"provider_message_id" text,
"provider_thread_id" text,
"from_address" text not null,
"to_addresses" text[] default '{}'::text[] not null,
"cc_addresses" text[] default '{}'::text[] not null,
"subject" text,
"body_text" text,
"body_html" text,
"status" text default 'received'::text not null,
"classification" text,
"classification_confidence" numeric(4,3),
"decision_reason" text,
"sent_at" timestamp with time zone,
"received_at" timestamp with time zone,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"header_message_id" text,
"in_reply_to" text,
"reference_headers" text[] default '{}'::text[] not null,
"snippet" text,
"raw_headers" jsonb default '{}'::jsonb not null,
"classification_method" text);
create table "public"."notification_deliveries"("id" uuid default gen_random_uuid() not null,
"lead_id" uuid not null,
"notification_type" text not null,
"status" text default 'pending'::text not null,
"provider_message_id" text,
"attempts" integer default 0 not null,
"last_error" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."organic_opportunities"("id" uuid default gen_random_uuid() not null,
"source_id" uuid,
"external_id" text,
"source_url" text not null,
"title" text,
"excerpt" text not null,
"author_display_name" text,
"community" text,
"published_at" timestamp with time zone,
"discovered_at" timestamp with time zone default now() not null,
"expires_at" timestamp with time zone default (now() + '14 days'::interval) not null,
"persona" text,
"intent_category" text,
"team_size_signal" text,
"seasonal_relevance" text,
"intent_score" integer,
"score_reasons" jsonb default '[]'::jsonb not null,
"confidence" numeric(4,3),
"status" text default 'new'::text not null,
"recommended_page" text,
"tracking_token" uuid default gen_random_uuid() not null,
"fingerprint" text not null,
"raw_data" jsonb default '{}'::jsonb not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."organic_sources"("id" uuid default gen_random_uuid() not null,
"source_key" text not null,
"source_type" text not null,
"display_name" text not null,
"enabled" boolean default false not null,
"config" jsonb default '{}'::jsonb not null,
"daily_cap" integer default 10 not null,
"last_run_at" timestamp with time zone,
"last_error" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."outreach_drafts"("id" uuid default gen_random_uuid() not null,
"prospect_id" uuid not null,
"signal_id" uuid,
"source_run_id" uuid,
"subject" text not null,
"body_text" text not null,
"personalization_evidence" jsonb default '[]'::jsonb not null,
"status" text default 'draft'::text not null,
"model" text,
"prompt_version" text default 'phase3-v1'::text not null,
"approval_notes" text,
"approved_at" timestamp with time zone,
"approved_by" text,
"fingerprint" text not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"sent_at" timestamp with time zone,
"provider_message_id" text,
"send_error" text,
"sequence_enrollment_id" uuid,
"sequence_step" integer,
"campaign_id" uuid);
create table "public"."portal_invitations"("id" uuid default gen_random_uuid() not null,
"client_contact_id" uuid not null,
"idempotency_key" text not null,
"status" text default 'pending'::text not null,
"auth_user_id" uuid,
"delivery_kind" text,
"provider_message_id" text,
"last_error" text,
"attempt_count" integer default 0 not null,
"sent_at" timestamp with time zone,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."production_record_classifications"("id" uuid default gen_random_uuid() not null,
"record_type" text not null,
"record_id" uuid not null,
"classification" text not null,
"reason" text not null,
"actor" text not null,
"evidence" jsonb default '{}'::jsonb not null,
"correlation_id" text,
"created_at" timestamp with time zone default clock_timestamp() not null);
create table "public"."proposals"("id" uuid default gen_random_uuid() not null,
"deal_id" uuid not null,
"prospect_id" uuid,
"recipient_email" text not null,
"package_name" text not null,
"price" numeric(12,2) not null,
"currency" text default 'usd'::text not null,
"expires_on" date not null,
"deposit_url" text not null,
"subject" text not null,
"body_text" text not null,
"status" text default 'draft'::text not null,
"approved_at" timestamp with time zone,
"approved_by" text,
"sent_at" timestamp with time zone,
"provider_message_id" text,
"last_error" text,
"metadata" jsonb default '{}'::jsonb not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"send_attempted_at" timestamp with time zone,
"reconciliation_attempts" integer default 0 not null);
create table "public"."prospects"("id" uuid default gen_random_uuid() not null,
"company_id" uuid,
"first_name" text,
"last_name" text,
"full_name" text,
"email" text,
"email_normalized" text generated always as (lower(TRIM(BOTH FROM email))) stored,
"phone" text,
"job_title" text,
"linkedin_url" text,
"source" text default 'inbound'::text not null,
"status" text default 'new'::text not null,
"score" numeric(7,3),
"score_reasons" jsonb default '[]'::jsonb not null,
"last_inbound_at" timestamp with time zone,
"last_outbound_at" timestamp with time zone,
"metadata" jsonb default '{}'::jsonb not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"audience_type" text default 'corporate'::text not null);
create table "public"."sales_response_drafts"("id" uuid default gen_random_uuid() not null,
"lead_id" uuid not null,
"prospect_id" uuid,
"deal_id" uuid,
"response_type" text not null,
"recipient_email" text not null,
"recommended_package" text not null,
"subject" text not null,
"generated_body" text not null,
"body_text" text not null,
"status" text default 'draft'::text not null,
"capacity_snapshot" jsonb default '{}'::jsonb not null,
"generated_by" text not null,
"approved_by" text,
"approved_at" timestamp with time zone,
"provider_message_id" text,
"sent_at" timestamp with time zone,
"last_error" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."sequence_enrollments"("id" uuid default gen_random_uuid() not null,
"sequence_id" uuid not null,
"prospect_id" uuid not null,
"status" text default 'pending'::text not null,
"current_step" integer default 0 not null,
"next_action_at" timestamp with time zone,
"stopped_reason" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."sequence_steps"("id" uuid default gen_random_uuid() not null,
"sequence_id" uuid not null,
"step_number" integer not null,
"delay_minutes" integer default 0 not null,
"subject_template" text not null,
"body_template" text not null,
"status" text default 'draft'::text not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."sequences"("id" uuid default gen_random_uuid() not null,
"name" text not null,
"description" text,
"channel" text default 'email'::text not null,
"status" text default 'draft'::text not null,
"requires_approval" boolean default true not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
create table "public"."signals"("id" uuid default gen_random_uuid() not null,
"company_id" uuid not null,
"signal_type" text not null,
"source_url" text,
"observed_at" timestamp with time zone default now() not null,
"expires_at" timestamp with time zone,
"strength" numeric(4,3) default 0.500 not null,
"evidence" text not null,
"raw_data" jsonb default '{}'::jsonb not null,
"fingerprint" text not null,
"created_at" timestamp with time zone default now() not null,
"intent_kind" text,
"event_type" text,
"reviewed_by" text,
"reviewed_at" timestamp with time zone);
create table "public"."source_runs"("id" uuid default gen_random_uuid() not null,
"run_type" text not null,
"provider" text not null,
"status" text default 'started'::text not null,
"records_scanned" integer default 0 not null,
"records_created" integer default 0 not null,
"records_updated" integer default 0 not null,
"cursor" jsonb default '{}'::jsonb not null,
"decision" jsonb default '{}'::jsonb not null,
"error" text,
"started_at" timestamp with time zone default now() not null,
"completed_at" timestamp with time zone,
"created_at" timestamp with time zone default now() not null);
create table "public"."suppression_list"("id" uuid default gen_random_uuid() not null,
"email" text not null,
"email_normalized" text generated always as (lower(TRIM(BOTH FROM email))) stored,
"reason" text not null,
"source" text,
"provider_event_id" text,
"created_at" timestamp with time zone default now() not null);
create table "public"."system_config"("id" boolean default true not null,
"master_enabled" boolean default false not null,
"inbound_auto_reply_enabled" boolean default false not null,
"nurture_enabled" boolean default false not null,
"prospecting_enabled" boolean default false not null,
"internal_notifications_enabled" boolean default true not null,
"daily_inbound_cap" integer default 25 not null,
"daily_nurture_cap" integer default 10 not null,
"daily_prospecting_cap" integer default 5 not null,
"escalation_confidence_threshold" numeric(4,3) default 0.800 not null,
"high_value_opportunity_threshold" numeric(12,2) default 5000 not null,
"prospecting_domain" text default 'tryteamtastic.com'::text not null,
"prospecting_from_email" text,
"updated_at" timestamp with time zone default now() not null,
"updated_by" text,
"gmail_ingestion_enabled" boolean default false not null,
"daily_report_enabled" boolean default true not null,
"daily_report_recipient" text,
"phase3_research_enabled" boolean default false not null,
"phase3_enrichment_enabled" boolean default false not null,
"phase3_scoring_enabled" boolean default false not null,
"phase3_drafting_enabled" boolean default false not null,
"phase3_minimum_score" numeric(7,3) default 65 not null,
"phase3_max_drafts_per_run" integer default 10 not null,
"phase3_signal_company_limit" integer default 5 not null,
"phase3_signal_lookback_days" integer default 7 not null,
"phase3_apollo_discovery_enabled" boolean default false not null,
"phase3_apollo_results_per_run" integer default 10 not null,
"phase3_apollo_enrichment_daily_cap" integer default 5 not null,
"phase4_lifecycle_enabled" boolean default false not null,
"phase4_email_enabled" boolean default false not null,
"phase4_learning_enabled" boolean default false not null,
"phase4_escalation_enabled" boolean default true not null,
"daily_client_lifecycle_cap" integer default 10 not null,
"native_booking_enabled" boolean default false not null,
"booking_email_enabled" boolean default false not null,
"daily_booking_email_cap" integer default 20 not null,
"booking_reminders_enabled" boolean default false not null,
"proposal_email_enabled" boolean default false not null,
"daily_proposal_cap" integer default 10 not null,
"outbound_auto_paused" boolean default false not null,
"sequence_followups_enabled" boolean default false not null,
"outbound_mode" text default 'off'::text not null,
"organic_research_enabled" boolean default false not null,
"organic_scoring_enabled" boolean default false not null,
"organic_drafting_enabled" boolean default false not null,
"organic_attribution_enabled" boolean default false not null,
"organic_daily_opportunity_cap" integer default 25 not null,
"organic_min_draft_score" integer default 80 not null,
"organic_reddit_commercial_approval_confirmed" boolean default false not null,
"growth_brief_enabled" boolean default true not null,
"warm_relationship_signals_enabled" boolean default false not null,
"closed_lost_reactivation_days" integer default 90 not null,
"incident_monitor_agent_log_cursor" bigint default 0 not null,
"marketing_reporting_sync_enabled" boolean default false not null,
"sales_reporting_since" timestamp with time zone,
"gmail_llm_classification_enabled" boolean default false not null,
"eddie_apollo_search_enabled" boolean default true not null,
"eddie_apollo_search_max_contacts" integer default 25 not null,
"eddie_apollo_search_daily_run_cap" integer default 3 not null,
"active_sales_campaign_id" uuid,
"prospecting_postal_address" text,
"family_competitor_research_enabled" boolean default false not null,
"advertising_master_enabled" boolean default false not null,
"advertising_safety_monitor_enabled" boolean default false not null,
"google_ads_write_enabled" boolean default false not null,
"meta_ads_write_enabled" boolean default false not null,
"google_ads_daily_cap_cents" integer default 1500 not null,
"meta_ads_daily_cap_cents" integer default 1000 not null,
"social_master_enabled" boolean default false not null,
"linkedin_write_enabled" boolean default false not null,
"instagram_write_enabled" boolean default false not null,
"facebook_write_enabled" boolean default false not null,
"x_write_enabled" boolean default false not null,
"social_generator_enabled" boolean default false not null,
"desk_autopilot_enabled" boolean default false not null,
"daily_report_voice_brief_enabled" boolean default false not null,
"manual_apollo_enrichment_enabled" boolean default false not null,
"manual_apollo_enrichment_credit_cost" integer,
"manual_apollo_enrichment_rate_verified_at" timestamp with time zone);
create table "public"."tasks"("id" uuid default gen_random_uuid() not null,
"prospect_id" uuid,
"client_id" uuid,
"event_id" uuid,
"title" text not null,
"description" text,
"status" text default 'open'::text not null,
"priority" text default 'normal'::text not null,
"due_at" timestamp with time zone,
"assigned_to" text default 'michael'::text not null,
"source" text,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"fingerprint" text);
create table "public"."users"("id" uuid not null,
"email" text,
"full_name" text,
"avatar_url" text,
"role" text default 'player'::text,
"active" boolean default true not null);
create table "public"."escalation_rules"("id" uuid default gen_random_uuid() not null,
"rule_key" text not null,
"description" text not null,
"match_type" text not null,
"pattern" text,
"threshold" numeric(12,3),
"priority" text default 'high'::text not null,
"active" boolean default true not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
alter table agent_log add constraint "agent_log_outcome_check" CHECK ((outcome = ANY (ARRAY['started'::text, 'completed'::text, 'skipped'::text, 'blocked'::text, 'failed'::text, 'escalated'::text])));
alter table booking_types add constraint "booking_types_buffer_after_minutes_check" CHECK (((buffer_after_minutes >= 0) AND (buffer_after_minutes <= 120)));
alter table booking_types add constraint "booking_types_buffer_before_minutes_check" CHECK (((buffer_before_minutes >= 0) AND (buffer_before_minutes <= 120)));
alter table booking_types add constraint "booking_types_duration_minutes_check" CHECK (((duration_minutes >= 5) AND (duration_minutes <= 240)));
alter table bookings add constraint "bookings_check" CHECK ((ends_at > starts_at));
alter table bookings add constraint "bookings_check1" CHECK (((blocked_starts_at <= starts_at) AND (blocked_ends_at >= ends_at)));
alter table bookings add constraint "bookings_check2" CHECK ((blocked_ends_at > blocked_starts_at));
alter table bookings add constraint "bookings_check3" CHECK (((status <> 'held'::text) OR (hold_expires_at IS NOT NULL)));
alter table bookings add constraint "bookings_check4" CHECK (((status <> 'confirmed'::text) OR (confirmed_at IS NOT NULL)));
alter table bookings add constraint "bookings_rescheduled_to_not_self" CHECK (((rescheduled_to_id IS NULL) OR (rescheduled_to_id <> id)));
alter table bookings add constraint "bookings_status_check" CHECK ((status = ANY (ARRAY['held'::text, 'confirmed'::text, 'completed'::text, 'cancelled'::text, 'rescheduled'::text, 'no_show'::text, 'expired'::text, 'failed'::text])));
alter table client_contacts add constraint "client_contacts_portal_invite_status_check" CHECK ((portal_invite_status = ANY (ARRAY['not_sent'::text, 'sending'::text, 'sent'::text, 'failed'::text])));
alter table client_contacts add constraint "client_contacts_portal_role_check" CHECK ((portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text, 'viewer'::text])));
alter table clients add constraint "clients_dedupe_status_check" CHECK ((dedupe_status = ANY (ARRAY['unreviewed'::text, 'reviewed'::text])));
alter table clients add constraint "clients_lifetime_value_check" CHECK ((lifetime_value >= (0)::numeric));
alter table companies add constraint "companies_employee_count_check" CHECK (((employee_count IS NULL) OR (employee_count >= 0)));
alter table companies add constraint "companies_lifecycle_stage_check" CHECK ((lifecycle_stage = ANY (ARRAY['prospect'::text, 'qualified'::text, 'opportunity'::text, 'client'::text, 'former_client'::text, 'disqualified'::text])));
alter table deals add constraint "deals_amount_refunded_check" CHECK ((amount_refunded >= (0)::numeric));
alter table deals add constraint "deals_budget_amount_check" CHECK (((budget_amount IS NULL) OR (budget_amount >= (0)::numeric)));
alter table deals add constraint "deals_call_outcome_check" CHECK (((call_outcome IS NULL) OR (call_outcome = ANY (ARRAY['qualified'::text, 'unqualified'::text, 'follow_up'::text, 'no_show'::text]))));
alter table deals add constraint "deals_check" CHECK (((outcome <> 'won'::text) OR (won_at IS NOT NULL)));
alter table deals add constraint "deals_check1" CHECK (((outcome <> 'lost'::text) OR ((lost_at IS NOT NULL) AND (NULLIF(TRIM(BOTH FROM lost_reason), ''::text) IS NOT NULL))));
alter table deals add constraint "deals_check2" CHECK (((stage <> 'closed_lost'::text) OR (outcome = 'lost'::text)));
alter table deals add constraint "deals_currency_check" CHECK ((currency ~ '^[a-z]{3}$'::text));
alter table deals add constraint "deals_expected_value_check" CHECK (((expected_value IS NULL) OR (expected_value >= (0)::numeric)));
alter table deals add constraint "deals_outcome_check" CHECK ((outcome = ANY (ARRAY['open'::text, 'won'::text, 'lost'::text])));
alter table deals add constraint "deals_refund_eligible_amount_check" CHECK ((refund_eligible_amount >= (0)::numeric));
alter table deals add constraint "deals_refund_eligible_percent_check" CHECK (((refund_eligible_percent >= 0) AND (refund_eligible_percent <= 100)));
alter table deals add constraint "deals_refund_status_check" CHECK ((refund_status = ANY (ARRAY['none'::text, 'partial'::text, 'full'::text])));
alter table deals add constraint "deals_stage_check" CHECK ((stage = ANY (ARRAY['new_lead'::text, 'qualified'::text, 'call_booked'::text, 'call_completed'::text, 'proposal_needed'::text, 'proposal_sent'::text, 'decision_pending'::text, 'deposit_paid'::text, 'event_scheduled'::text, 'completed'::text, 'rebooking'::text, 'closed_lost'::text, 'cancelled'::text])));
alter table eddie_campaigns add constraint "eddie_campaigns_assets_check" CHECK ((jsonb_typeof(assets) = 'object'::text));
alter table eddie_campaigns add constraint "eddie_campaigns_candidate_limit_check" CHECK (((candidate_limit >= 1) AND (candidate_limit <= 30)));
alter table eddie_campaigns add constraint "eddie_campaigns_check" CHECK (((approved_at IS NULL) = (approved_by IS NULL)));
alter table eddie_campaigns add constraint "eddie_campaigns_discovery_page_check" CHECK ((discovery_page > 0));
alter table eddie_campaigns add constraint "eddie_campaigns_discovery_page_size_check" CHECK (((discovery_page_size >= 1) AND (discovery_page_size <= 25)));
alter table eddie_campaigns add constraint "eddie_campaigns_enrichment_limit_check" CHECK (((enrichment_limit >= 0) AND (enrichment_limit <= 25)));
alter table eddie_campaigns add constraint "eddie_campaigns_landing_path_check" CHECK ((landing_path ~ '^/[a-z0-9/-]+$'::text));
alter table eddie_campaigns add constraint "eddie_campaigns_offer_check" CHECK (((char_length(offer) >= 10) AND (char_length(offer) <= 1200)));
alter table eddie_campaigns add constraint "eddie_campaigns_research_status_check" CHECK ((research_status = ANY (ARRAY['paused'::text, 'researching'::text])));
alter table email_send_counters add constraint "email_send_counters_check" CHECK (((sent_count >= 0) AND (sent_count <= reserved_count)));
alter table email_send_counters add constraint "email_send_counters_check1" CHECK (((failed_count >= 0) AND (failed_count <= reserved_count)));
alter table email_send_counters add constraint "email_send_counters_message_type_check" CHECK ((message_type = ANY (ARRAY['inbound_confirmation'::text, 'nurture'::text, 'prospecting'::text, 'client_lifecycle'::text, 'internal_notification'::text, 'booking'::text, 'proposal'::text, 'office_sign_in'::text])));
alter table email_send_counters add constraint "email_send_counters_reserved_count_check" CHECK ((reserved_count >= 0));
alter table event_experience_proposals add constraint "event_experience_proposals_lineup_check" CHECK ((jsonb_typeof(lineup) = 'array'::text));
alter table event_experience_proposals add constraint "event_experience_proposals_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'changes_requested'::text, 'superseded'::text])));
alter table event_experience_proposals add constraint "event_experience_proposals_version_check" CHECK ((version > 0));
alter table events add constraint "events_attendee_count_check" CHECK (((attendee_count IS NULL) OR (attendee_count >= 0)));
alter table events add constraint "events_delivery_channel_check" CHECK ((delivery_channel = ANY (ARRAY['zoom_broadcast'::text, 'webcam_pods'::text])));
alter table events add constraint "events_gameplay_mode_check" CHECK ((mode = ANY (ARRAY['individual'::text, 'team'::text])));
alter table events add constraint "events_value_check" CHECK (((value IS NULL) OR (value >= (0)::numeric)));
alter table final_production_certifications add constraint "final_production_certifications_status_check" CHECK ((status = ANY (ARRAY['running'::text, 'ready_for_signoff'::text, 'passed'::text, 'failed'::text])));
alter table leads add constraint "leads_audience_type_check" CHECK ((audience_type = ANY (ARRAY['corporate'::text, 'family'::text, 'friends'::text, 'other_private_event'::text])));
alter table leads add constraint "leads_lead_score_override_check" CHECK (((lead_score_override >= 0) AND (lead_score_override <= 100)));
alter table marketing_email_attempts add constraint "marketing_email_attempts_check" CHECK (((status <> ALL (ARRAY['accepted'::text, 'recorded'::text])) OR ((provider_message_id IS NOT NULL) AND (accepted_at IS NOT NULL))));
alter table marketing_email_attempts add constraint "marketing_email_attempts_kind_check" CHECK ((kind = ANY (ARRAY['prospecting'::text, 'nurture'::text])));
alter table marketing_email_attempts add constraint "marketing_email_attempts_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'blocked'::text, 'uncertain'::text, 'accepted'::text, 'recorded'::text])));
alter table messages add constraint "messages_channel_check" CHECK ((channel = 'email'::text));
alter table messages add constraint "messages_classification_check" CHECK (((classification IS NULL) OR (classification = ANY (ARRAY['interested'::text, 'pricing_request'::text, 'booking_request'::text, 'objection'::text, 'not_now'::text, 'not_interested'::text, 'question'::text, 'referral'::text, 'unsubscribe'::text, 'out_of_office'::text, 'complaint'::text, 'legal'::text, 'unknown'::text]))));
alter table messages add constraint "messages_classification_confidence_check" CHECK (((classification_confidence IS NULL) OR ((classification_confidence >= (0)::numeric) AND (classification_confidence <= (1)::numeric))));
alter table messages add constraint "messages_direction_check" CHECK ((direction = ANY (ARRAY['inbound'::text, 'outbound'::text])));
alter table messages add constraint "messages_message_type_check" CHECK ((message_type = ANY (ARRAY['inbound_reply'::text, 'inbound_confirmation'::text, 'nurture'::text, 'prospecting'::text, 'client_lifecycle'::text, 'manual'::text, 'internal_notification'::text, 'booking'::text, 'proposal'::text])));
alter table messages add constraint "messages_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'approval_required'::text, 'queued'::text, 'reserved'::text, 'sent'::text, 'delivered'::text, 'received'::text, 'failed'::text, 'bounced'::text, 'complained'::text, 'suppressed'::text])));
alter table organic_opportunities add constraint "organic_opportunities_confidence_check" CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric)));
alter table organic_opportunities add constraint "organic_opportunities_intent_score_check" CHECK (((intent_score >= 0) AND (intent_score <= 100)));
alter table organic_opportunities add constraint "organic_opportunities_status_check" CHECK ((status = ANY (ARRAY['new'::text, 'scored'::text, 'review'::text, 'drafted'::text, 'approved'::text, 'posted'::text, 'dismissed'::text, 'expired'::text, 'blocked'::text, 'converted'::text])));
alter table organic_sources add constraint "organic_sources_daily_cap_check" CHECK (((daily_cap >= 0) AND (daily_cap <= 100)));
alter table organic_sources add constraint "organic_sources_source_type_check" CHECK ((source_type = ANY (ARRAY['reddit_api'::text, 'manual'::text, 'public_web'::text, 'existing_signal'::text])));
alter table outreach_drafts add constraint "outreach_drafts_check" CHECK (((status <> 'approved'::text) OR ((approved_at IS NOT NULL) AND (approved_by IS NOT NULL))));
alter table outreach_drafts add constraint "outreach_drafts_sent_requires_metadata" CHECK (((status <> 'sent'::text) OR ((sent_at IS NOT NULL) AND (provider_message_id IS NOT NULL))));
alter table outreach_drafts add constraint "outreach_drafts_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'review'::text, 'approved'::text, 'rejected'::text, 'retired'::text, 'sending'::text, 'sent'::text, 'failed'::text])));
alter table portal_invitations add constraint "portal_invitations_attempt_count_check" CHECK ((attempt_count >= 0));
alter table portal_invitations add constraint "portal_invitations_delivery_kind_check" CHECK ((delivery_kind = ANY (ARRAY['invite'::text, 'magic_link'::text, 'login_notice'::text])));
alter table portal_invitations add constraint "portal_invitations_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'failed'::text])));
alter table production_record_classifications add constraint "production_record_classifications_classification_check" CHECK ((classification = ANY (ARRAY['production'::text, 'test_qa'::text, 'certification'::text, 'research_seed'::text, 'unresolved'::text])));
alter table production_record_classifications add constraint "production_record_classifications_record_type_check" CHECK ((record_type = ANY (ARRAY['lead'::text, 'prospect'::text, 'booking'::text, 'deal'::text, 'task'::text, 'client'::text])));
alter table proposals add constraint "proposals_check" CHECK (((status <> ALL (ARRAY['approved'::text, 'sent'::text])) OR ((approved_at IS NOT NULL) AND (approved_by IS NOT NULL))));
alter table proposals add constraint "proposals_check1" CHECK (((status <> 'sent'::text) OR ((sent_at IS NOT NULL) AND (provider_message_id IS NOT NULL))));
alter table proposals add constraint "proposals_currency_check" CHECK ((currency ~ '^[a-z]{3}$'::text));
alter table proposals add constraint "proposals_price_check" CHECK ((price >= (0)::numeric));
alter table proposals add constraint "proposals_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'sending'::text, 'sent'::text, 'send_failed'::text, 'reconcile_required'::text, 'rejected'::text, 'expired'::text, 'approved'::text, 'failed'::text])));
alter table prospects add constraint "prospects_audience_type_check" CHECK ((audience_type = ANY (ARRAY['corporate'::text, 'family'::text, 'friends'::text, 'other_private_event'::text, 'mixed'::text])));
alter table prospects add constraint "prospects_status_check" CHECK ((status = ANY (ARRAY['new'::text, 'researching'::text, 'qualified'::text, 'nurturing'::text, 'contacted'::text, 'replied'::text, 'interested'::text, 'not_interested'::text, 'converted'::text, 'suppressed'::text, 'disqualified'::text])));
alter table sales_response_drafts add constraint "sales_response_drafts_response_type_check" CHECK ((response_type = ANY (ARRAY['availability'::text, 'discovery_call'::text, 'proposal'::text, 'deposit_request'::text])));
alter table sales_response_drafts add constraint "sales_response_drafts_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'sending'::text, 'sent'::text, 'send_failed'::text, 'rejected'::text, 'reconcile_required'::text])));
alter table sequence_enrollments add constraint "sequence_enrollments_current_step_check" CHECK ((current_step >= 0));
alter table sequence_enrollments add constraint "sequence_enrollments_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'paused'::text, 'completed'::text, 'stopped_reply'::text, 'stopped_suppressed'::text, 'stopped_missing_step'::text, 'failed'::text])));
alter table sequence_steps add constraint "sequence_steps_delay_minutes_check" CHECK ((delay_minutes >= 0));
alter table sequence_steps add constraint "sequence_steps_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'approved'::text, 'retired'::text])));
alter table sequence_steps add constraint "sequence_steps_step_number_check" CHECK ((step_number > 0));
alter table sequences add constraint "sequences_channel_check" CHECK ((channel = 'email'::text));
alter table sequences add constraint "sequences_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'approval'::text, 'active'::text, 'paused'::text, 'retired'::text])));
alter table signals add constraint "signals_event_type_check" CHECK ((event_type = ANY (ARRAY['offsite'::text, 'onboarding'::text, 'employee_appreciation'::text, 'holiday'::text, 'team_event'::text])));
alter table signals add constraint "signals_intent_kind_check" CHECK ((intent_kind = ANY (ARRAY['direct_intent'::text, 'company_activity'::text, 'seasonal'::text])));
alter table signals add constraint "signals_strength_check" CHECK (((strength >= (0)::numeric) AND (strength <= (1)::numeric)));
alter table source_runs add constraint "source_runs_records_created_check" CHECK ((records_created >= 0));
alter table source_runs add constraint "source_runs_records_scanned_check" CHECK ((records_scanned >= 0));
alter table source_runs add constraint "source_runs_records_updated_check" CHECK ((records_updated >= 0));
alter table source_runs add constraint "source_runs_run_type_check" CHECK ((run_type = ANY (ARRAY['signal_research'::text, 'apollo_enrichment'::text, 'prospect_scoring'::text, 'outreach_drafting'::text])));
alter table source_runs add constraint "source_runs_status_check" CHECK ((status = ANY (ARRAY['started'::text, 'completed'::text, 'partial'::text, 'failed'::text, 'skipped'::text])));
alter table suppression_list add constraint "suppression_list_reason_check" CHECK ((reason = ANY (ARRAY['unsubscribe'::text, 'complaint'::text, 'hard_bounce'::text, 'manual'::text, 'legal'::text, 'invalid'::text])));
alter table system_config add constraint "system_config_closed_lost_reactivation_days_check" CHECK (((closed_lost_reactivation_days >= 14) AND (closed_lost_reactivation_days <= 730)));
alter table system_config add constraint "system_config_daily_booking_email_cap_check" CHECK (((daily_booking_email_cap >= 0) AND (daily_booking_email_cap <= 200)));
alter table system_config add constraint "system_config_daily_client_lifecycle_cap_check" CHECK (((daily_client_lifecycle_cap >= 0) AND (daily_client_lifecycle_cap <= 100)));
alter table system_config add constraint "system_config_daily_inbound_cap_check" CHECK (((daily_inbound_cap >= 0) AND (daily_inbound_cap <= 500)));
alter table system_config add constraint "system_config_daily_nurture_cap_check" CHECK (((daily_nurture_cap >= 0) AND (daily_nurture_cap <= 500)));
alter table system_config add constraint "system_config_daily_proposal_cap_check" CHECK (((daily_proposal_cap >= 0) AND (daily_proposal_cap <= 50)));
alter table system_config add constraint "system_config_daily_prospecting_cap_check" CHECK (((daily_prospecting_cap >= 0) AND (daily_prospecting_cap <= 500)));
alter table system_config add constraint "system_config_eddie_apollo_search_daily_run_cap_check" CHECK (((eddie_apollo_search_daily_run_cap >= 0) AND (eddie_apollo_search_daily_run_cap <= 10)));
alter table system_config add constraint "system_config_eddie_apollo_search_max_contacts_check" CHECK (((eddie_apollo_search_max_contacts >= 1) AND (eddie_apollo_search_max_contacts <= 25)));
alter table system_config add constraint "system_config_escalation_confidence_threshold_check" CHECK (((escalation_confidence_threshold >= (0)::numeric) AND (escalation_confidence_threshold <= (1)::numeric)));
alter table system_config add constraint "system_config_google_ads_daily_cap_cents_check" CHECK (((google_ads_daily_cap_cents >= 100) AND (google_ads_daily_cap_cents <= 100000)));
alter table system_config add constraint "system_config_high_value_opportunity_threshold_check" CHECK ((high_value_opportunity_threshold >= (0)::numeric));
alter table system_config add constraint "system_config_id_check" CHECK (id);
alter table system_config add constraint "system_config_manual_apollo_enrichment_credit_cost_check" CHECK ((manual_apollo_enrichment_credit_cost = 1));
alter table system_config add constraint "system_config_meta_ads_daily_cap_cents_check" CHECK (((meta_ads_daily_cap_cents >= 100) AND (meta_ads_daily_cap_cents <= 100000)));
alter table system_config add constraint "system_config_organic_daily_opportunity_cap_check" CHECK (((organic_daily_opportunity_cap >= 0) AND (organic_daily_opportunity_cap <= 250)));
alter table system_config add constraint "system_config_organic_min_draft_score_check" CHECK (((organic_min_draft_score >= 0) AND (organic_min_draft_score <= 100)));
alter table system_config add constraint "system_config_outbound_mode_check" CHECK ((outbound_mode = ANY (ARRAY['off'::text, 'review'::text, 'autonomous'::text])));
alter table system_config add constraint "system_config_phase3_apollo_enrichment_daily_cap_check" CHECK (((phase3_apollo_enrichment_daily_cap >= 0) AND (phase3_apollo_enrichment_daily_cap <= 25)));
alter table system_config add constraint "system_config_phase3_apollo_results_per_run_check" CHECK (((phase3_apollo_results_per_run >= 1) AND (phase3_apollo_results_per_run <= 25)));
alter table system_config add constraint "system_config_phase3_max_drafts_per_run_check" CHECK (((phase3_max_drafts_per_run >= 0) AND (phase3_max_drafts_per_run <= 100)));
alter table system_config add constraint "system_config_phase3_minimum_score_check" CHECK (((phase3_minimum_score >= (0)::numeric) AND (phase3_minimum_score <= (100)::numeric)));
alter table system_config add constraint "system_config_phase3_signal_company_limit_check" CHECK (((phase3_signal_company_limit >= 1) AND (phase3_signal_company_limit <= 25)));
alter table system_config add constraint "system_config_phase3_signal_lookback_days_check" CHECK (((phase3_signal_lookback_days >= 1) AND (phase3_signal_lookback_days <= 30)));
alter table system_config add constraint "system_config_prospecting_postal_address_check" CHECK ((length(prospecting_postal_address) <= 500));
alter table tasks add constraint "tasks_priority_check" CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text])));
alter table tasks add constraint "tasks_status_check" CHECK ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text])));
alter table auth.users add constraint "users_email_change_confirm_status_check" CHECK (((email_change_confirm_status >= 0) AND (email_change_confirm_status <= 2)));
alter table agent_log add constraint "agent_log_pkey" PRIMARY KEY (id);
alter table booking_types add constraint "booking_types_pkey" PRIMARY KEY (id);
alter table bookings add constraint "bookings_pkey" PRIMARY KEY (id);
alter table client_contacts add constraint "client_contacts_pkey" PRIMARY KEY (id);
alter table clients add constraint "clients_pkey" PRIMARY KEY (id);
alter table companies add constraint "companies_pkey" PRIMARY KEY (id);
alter table deals add constraint "deals_pkey" PRIMARY KEY (id);
alter table eddie_campaigns add constraint "eddie_campaigns_pkey" PRIMARY KEY (id);
alter table email_send_counters add constraint "email_send_counters_pkey" PRIMARY KEY (send_date, message_type);
alter table event_experience_proposals add constraint "event_experience_proposals_pkey" PRIMARY KEY (id);
alter table events add constraint "events_pkey" PRIMARY KEY (id);
alter table final_production_certifications add constraint "final_production_certifications_pkey" PRIMARY KEY (id);
alter table leads add constraint "leads_pkey" PRIMARY KEY (id);
alter table marketing_email_attempts add constraint "marketing_email_attempts_pkey" PRIMARY KEY (id);
alter table messages add constraint "messages_pkey" PRIMARY KEY (id);
alter table notification_deliveries add constraint "notification_deliveries_pkey" PRIMARY KEY (id);
alter table organic_opportunities add constraint "organic_opportunities_pkey" PRIMARY KEY (id);
alter table organic_sources add constraint "organic_sources_pkey" PRIMARY KEY (id);
alter table outreach_drafts add constraint "outreach_drafts_pkey" PRIMARY KEY (id);
alter table portal_invitations add constraint "portal_invitations_pkey" PRIMARY KEY (id);
alter table production_record_classifications add constraint "production_record_classifications_pkey" PRIMARY KEY (id);
alter table proposals add constraint "proposals_pkey" PRIMARY KEY (id);
alter table prospects add constraint "prospects_pkey" PRIMARY KEY (id);
alter table sales_response_drafts add constraint "sales_response_drafts_pkey" PRIMARY KEY (id);
alter table sequence_enrollments add constraint "sequence_enrollments_pkey" PRIMARY KEY (id);
alter table sequence_steps add constraint "sequence_steps_pkey" PRIMARY KEY (id);
alter table sequences add constraint "sequences_pkey" PRIMARY KEY (id);
alter table signals add constraint "signals_pkey" PRIMARY KEY (id);
alter table source_runs add constraint "source_runs_pkey" PRIMARY KEY (id);
alter table suppression_list add constraint "suppression_list_pkey" PRIMARY KEY (id);
alter table system_config add constraint "system_config_pkey" PRIMARY KEY (id);
alter table tasks add constraint "tasks_pkey" PRIMARY KEY (id);
alter table auth.users add constraint "users_pkey" PRIMARY KEY (id);
alter table users add constraint "users_pkey" PRIMARY KEY (id);
-- Dependency-only events constraint trigger is excluded: gameplay/server behavior is out of scope; no event rows are exercised.
alter table booking_types add constraint "booking_types_slug_key" UNIQUE (slug);
alter table bookings add constraint "bookings_manage_token_hash_key" UNIQUE (manage_token_hash);
alter table client_contacts add constraint "client_contacts_client_id_email_key" UNIQUE (client_id, email);
alter table deals add constraint "deals_primary_booking_id_key" UNIQUE (primary_booking_id);
alter table event_experience_proposals add constraint "event_experience_proposals_event_id_version_key" UNIQUE (event_id, version);
alter table events add constraint "events_host_code_key" UNIQUE (host_code);
alter table marketing_email_attempts add constraint "marketing_email_attempts_idempotency_key_key" UNIQUE (idempotency_key);
alter table marketing_email_attempts add constraint "marketing_email_attempts_provider_message_id_key" UNIQUE (provider_message_id);
alter table notification_deliveries add constraint "notification_deliveries_lead_id_notification_type_key" UNIQUE (lead_id, notification_type);
alter table organic_opportunities add constraint "organic_opportunities_fingerprint_key" UNIQUE (fingerprint);
alter table organic_opportunities add constraint "organic_opportunities_tracking_token_key" UNIQUE (tracking_token);
alter table organic_sources add constraint "organic_sources_source_key_key" UNIQUE (source_key);
alter table outreach_drafts add constraint "outreach_drafts_fingerprint_key" UNIQUE (fingerprint);
alter table portal_invitations add constraint "portal_invitations_client_contact_id_idempotency_key_key" UNIQUE (client_contact_id, idempotency_key);
alter table production_record_classifications add constraint "production_record_classifications_correlation_id_key" UNIQUE (correlation_id);
alter table sequence_enrollments add constraint "sequence_enrollments_sequence_id_prospect_id_key" UNIQUE (sequence_id, prospect_id);
alter table sequence_steps add constraint "sequence_steps_sequence_id_step_number_key" UNIQUE (sequence_id, step_number);
alter table sequences add constraint "sequences_name_key" UNIQUE (name);
alter table signals add constraint "signals_fingerprint_key" UNIQUE (fingerprint);
alter table suppression_list add constraint "suppression_list_email_normalized_key" UNIQUE (email_normalized);
alter table auth.users add constraint "users_phone_key" UNIQUE (phone);
alter table bookings add constraint "bookings_no_active_overlap" EXCLUDE USING gist (tstzrange(blocked_starts_at, blocked_ends_at, '[)'::text) WITH &&) WHERE ((status = ANY (ARRAY['held'::text, 'confirmed'::text])));
alter table public.escalation_rules add constraint "escalation_rules_check" CHECK (((match_type = 'keyword'::text) = (pattern IS NOT NULL)));
alter table public.escalation_rules add constraint "escalation_rules_check1" CHECK (((match_type = ANY (ARRAY['value_above'::text, 'confidence_below'::text])) = (threshold IS NOT NULL)));
alter table public.escalation_rules add constraint "escalation_rules_match_type_check" CHECK ((match_type = ANY (ARRAY['keyword'::text, 'value_above'::text, 'confidence_below'::text])));
alter table public.escalation_rules add constraint "escalation_rules_pkey" PRIMARY KEY (id);
alter table public.escalation_rules add constraint "escalation_rules_priority_check" CHECK ((priority = ANY (ARRAY['normal'::text, 'high'::text, 'urgent'::text])));
alter table public.escalation_rules add constraint "escalation_rules_rule_key_key" UNIQUE (rule_key);
alter table agent_log add constraint "agent_log_message_id_fkey" FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE SET NULL;
alter table agent_log add constraint "agent_log_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE SET NULL;
alter table bookings add constraint "bookings_booking_type_id_fkey" FOREIGN KEY (booking_type_id) REFERENCES booking_types(id) ON DELETE RESTRICT;
alter table bookings add constraint "bookings_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
alter table bookings add constraint "bookings_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE RESTRICT;
alter table bookings add constraint "bookings_rescheduled_from_id_fkey" FOREIGN KEY (rescheduled_from_id) REFERENCES bookings(id) ON DELETE SET NULL;
alter table bookings add constraint "bookings_rescheduled_to_id_fkey" FOREIGN KEY (rescheduled_to_id) REFERENCES bookings(id) ON DELETE SET NULL;
alter table client_contacts add constraint "client_contacts_client_id_fkey" FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE;
alter table client_contacts add constraint "client_contacts_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table clients add constraint "clients_account_owner_id_fkey" FOREIGN KEY (account_owner_id) REFERENCES users(id) ON DELETE SET NULL;
alter table clients add constraint "clients_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL;
alter table clients add constraint "clients_primary_prospect_id_fkey" FOREIGN KEY (primary_prospect_id) REFERENCES prospects(id) ON DELETE SET NULL;
alter table deals add constraint "deals_client_id_fkey" FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL;
alter table deals add constraint "deals_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL;
alter table deals add constraint "deals_event_id_fkey" FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL;
alter table deals add constraint "deals_primary_booking_id_fkey" FOREIGN KEY (primary_booking_id) REFERENCES bookings(id) ON DELETE SET NULL;
alter table deals add constraint "deals_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE SET NULL;
alter table eddie_campaigns add constraint "eddie_campaigns_signal_id_fkey" FOREIGN KEY (signal_id) REFERENCES organic_opportunities(id) ON DELETE RESTRICT;
alter table event_experience_proposals add constraint "event_experience_proposals_event_id_fkey" FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE;
alter table event_experience_proposals add constraint "event_experience_proposals_proposed_by_fkey" FOREIGN KEY (proposed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table event_experience_proposals add constraint "event_experience_proposals_responded_by_fkey" FOREIGN KEY (responded_by) REFERENCES client_contacts(id) ON DELETE SET NULL;
alter table events add constraint "events_archived_by_fkey" FOREIGN KEY (archived_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table events add constraint "events_client_id_fkey" FOREIGN KEY (client_id) REFERENCES clients(id);
alter table events add constraint "events_current_experience_proposal_id_fkey" FOREIGN KEY (current_experience_proposal_id) REFERENCES event_experience_proposals(id) ON DELETE SET NULL;
alter table events add constraint "events_draft_owner_id_fkey" FOREIGN KEY (draft_owner_id) REFERENCES users(id) ON DELETE SET NULL;
alter table events add constraint "events_host_id_fkey" FOREIGN KEY (host_id) REFERENCES users(id);
alter table final_production_certifications add constraint "final_production_certifications_pilot_client_id_fkey" FOREIGN KEY (pilot_client_id) REFERENCES clients(id) ON DELETE SET NULL;
alter table final_production_certifications add constraint "final_production_certifications_pilot_lead_id_fkey" FOREIGN KEY (pilot_lead_id) REFERENCES leads(id) ON DELETE SET NULL;
alter table final_production_certifications add constraint "final_production_certifications_pilot_portal_invitation_id_fkey" FOREIGN KEY (pilot_portal_invitation_id) REFERENCES portal_invitations(id) ON DELETE SET NULL;
alter table leads add constraint "leads_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE SET NULL;
alter table marketing_email_attempts add constraint "marketing_email_attempts_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id);
alter table messages add constraint "messages_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE SET NULL;
alter table messages add constraint "messages_sequence_enrollment_id_fkey" FOREIGN KEY (sequence_enrollment_id) REFERENCES sequence_enrollments(id) ON DELETE SET NULL;
alter table notification_deliveries add constraint "notification_deliveries_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
alter table organic_opportunities add constraint "organic_opportunities_source_id_fkey" FOREIGN KEY (source_id) REFERENCES organic_sources(id) ON DELETE SET NULL;
alter table outreach_drafts add constraint "outreach_drafts_campaign_id_fkey" FOREIGN KEY (campaign_id) REFERENCES eddie_campaigns(id);
alter table outreach_drafts add constraint "outreach_drafts_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE;
alter table outreach_drafts add constraint "outreach_drafts_sequence_enrollment_id_fkey" FOREIGN KEY (sequence_enrollment_id) REFERENCES sequence_enrollments(id) ON DELETE SET NULL;
alter table outreach_drafts add constraint "outreach_drafts_signal_id_fkey" FOREIGN KEY (signal_id) REFERENCES signals(id) ON DELETE SET NULL;
alter table outreach_drafts add constraint "outreach_drafts_source_run_id_fkey" FOREIGN KEY (source_run_id) REFERENCES source_runs(id) ON DELETE SET NULL;
alter table portal_invitations add constraint "portal_invitations_client_contact_id_fkey" FOREIGN KEY (client_contact_id) REFERENCES client_contacts(id) ON DELETE CASCADE;
alter table proposals add constraint "proposals_deal_id_fkey" FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE;
alter table proposals add constraint "proposals_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE SET NULL;
alter table prospects add constraint "prospects_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL;
alter table sales_response_drafts add constraint "sales_response_drafts_deal_id_fkey" FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE SET NULL;
alter table sales_response_drafts add constraint "sales_response_drafts_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
alter table sales_response_drafts add constraint "sales_response_drafts_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE SET NULL;
alter table sequence_enrollments add constraint "sequence_enrollments_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE;
alter table sequence_enrollments add constraint "sequence_enrollments_sequence_id_fkey" FOREIGN KEY (sequence_id) REFERENCES sequences(id) ON DELETE RESTRICT;
alter table sequence_steps add constraint "sequence_steps_sequence_id_fkey" FOREIGN KEY (sequence_id) REFERENCES sequences(id) ON DELETE CASCADE;
alter table signals add constraint "signals_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE;
alter table system_config add constraint "system_config_active_sales_campaign_id_fkey" FOREIGN KEY (active_sales_campaign_id) REFERENCES eddie_campaigns(id);
alter table tasks add constraint "tasks_client_id_fkey" FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE;
alter table tasks add constraint "tasks_event_id_fkey" FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE;
alter table tasks add constraint "tasks_prospect_id_fkey" FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE;
alter table users add constraint "users_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id);
CREATE INDEX tasks_event_id_idx ON public.tasks USING btree (event_id);
CREATE INDEX bookings_prospect_idx ON public.bookings USING btree (prospect_id, created_at DESC);
CREATE INDEX sales_response_drafts_prospect_id_idx ON public.sales_response_drafts USING btree (prospect_id);
CREATE INDEX deals_decision_date_idx ON public.deals USING btree (decision_date) WHERE (outcome = 'open'::text);
CREATE INDEX client_contacts_unclaimed_email_idx ON public.client_contacts USING btree (lower(TRIM(BOTH FROM email))) WHERE (user_id IS NULL);
CREATE INDEX bookings_lead_id_idx ON public.bookings USING btree (lead_id);
CREATE INDEX leads_email_normalized_created_idx ON public.leads USING btree (email_normalized, created_at DESC);
CREATE INDEX tasks_prospect_id_idx ON public.tasks USING btree (prospect_id);
CREATE INDEX messages_sequence_enrollment_id_idx ON public.messages USING btree (sequence_enrollment_id);
CREATE INDEX prospects_company_idx ON public.prospects USING btree (company_id, status);
CREATE UNIQUE INDEX client_contacts_one_user_idx ON public.client_contacts USING btree (user_id) WHERE (user_id IS NOT NULL);
CREATE INDEX organic_opportunities_expiry_idx ON public.organic_opportunities USING btree (expires_at) WHERE (status <> ALL (ARRAY['converted'::text, 'dismissed'::text, 'expired'::text, 'blocked'::text]));
CREATE INDEX events_lifecycle_status_schedule_idx ON public.events USING btree (status, scheduled_start_time) WHERE (archived_at IS NULL);
CREATE INDEX eddie_campaigns_recent_idx ON public.eddie_campaigns USING btree (created_at DESC);
CREATE INDEX users_is_anonymous_idx ON auth.users USING btree (is_anonymous);
CREATE UNIQUE INDEX proposals_one_active_per_deal_idx ON public.proposals USING btree (deal_id) WHERE (status = ANY (ARRAY['draft'::text, 'approved'::text]));
CREATE INDEX sales_response_drafts_deal_id_idx ON public.sales_response_drafts USING btree (deal_id);
CREATE UNIQUE INDEX reauthentication_token_idx ON auth.users USING btree (reauthentication_token) WHERE ((reauthentication_token)::text !~ '^[0-9 ]*$'::text);
CREATE INDEX events_draft_owner_updated_idx ON public.events USING btree (draft_owner_id, updated_at DESC) WHERE ((status = 'draft'::event_status) AND (archived_at IS NULL));
CREATE UNIQUE INDEX portal_invitations_one_sending_contact ON public.portal_invitations USING btree (client_contact_id) WHERE (status = 'sending'::text);
CREATE UNIQUE INDEX tasks_fingerprint_key ON public.tasks USING btree (fingerprint) WHERE (fingerprint IS NOT NULL);
CREATE INDEX agent_log_recent_failures_idx ON public.agent_log USING btree (created_at DESC) WHERE (outcome = ANY (ARRAY['failed'::text, 'blocked'::text, 'escalated'::text]));
CREATE INDEX messages_prospect_timeline_idx ON public.messages USING btree (prospect_id, created_at DESC);
CREATE INDEX agent_log_run_idx ON public.agent_log USING btree (run_id, created_at);
CREATE UNIQUE INDEX companies_domain_key ON public.companies USING btree (lower(domain)) WHERE (domain IS NOT NULL);
CREATE UNIQUE INDEX messages_provider_id_key ON public.messages USING btree (provider, provider_message_id) WHERE ((provider IS NOT NULL) AND (provider_message_id IS NOT NULL));
CREATE INDEX sequence_enrollments_prospect_id_idx ON public.sequence_enrollments USING btree (prospect_id);
CREATE INDEX bookings_email_idx ON public.bookings USING btree (email_normalized, created_at DESC);
CREATE INDEX proposals_review_idx ON public.proposals USING btree (status, created_at) WHERE (status = ANY (ARRAY['draft'::text, 'approved'::text, 'failed'::text]));
CREATE INDEX bookings_rescheduled_to_idx ON public.bookings USING btree (rescheduled_to_id) WHERE (rescheduled_to_id IS NOT NULL);
CREATE INDEX outreach_drafts_review_idx ON public.outreach_drafts USING btree (created_at) WHERE (status = ANY (ARRAY['draft'::text, 'review'::text]));
CREATE UNIQUE INDEX leads_submission_id_key ON public.leads USING btree (submission_id);
CREATE UNIQUE INDEX users_email_partial_key ON auth.users USING btree (email) WHERE (is_sso_user = false);
CREATE INDEX prospects_sales_campaign_idx ON public.prospects USING btree (((metadata ->> 'campaign_id'::text)));
CREATE UNIQUE INDEX email_change_token_new_idx ON auth.users USING btree (email_change_token_new) WHERE ((email_change_token_new)::text !~ '^[0-9 ]*$'::text);
CREATE INDEX outreach_drafts_signal_id_idx ON public.outreach_drafts USING btree (signal_id);
CREATE INDEX organic_opportunities_source_id_idx ON public.organic_opportunities USING btree (source_id);
CREATE UNIQUE INDEX prospects_email_key ON public.prospects USING btree (email_normalized) WHERE (email_normalized IS NOT NULL);
CREATE INDEX marketing_email_attempts_recovery ON public.marketing_email_attempts USING btree (kind, created_at) WHERE (status = 'accepted'::text);
CREATE INDEX client_contacts_user_id_idx ON public.client_contacts USING btree (user_id) WHERE (user_id IS NOT NULL);
CREATE INDEX outreach_drafts_prospect_idx ON public.outreach_drafts USING btree (prospect_id, created_at DESC);
CREATE INDEX final_production_certifications_status_end_idx ON public.final_production_certifications USING btree (status, observation_ends_at);
CREATE UNIQUE INDEX email_change_token_current_idx ON auth.users USING btree (email_change_token_current) WHERE ((email_change_token_current)::text !~ '^[0-9 ]*$'::text);
CREATE INDEX clients_normalized_name_idx ON public.clients USING btree (normalized_name) WHERE (normalized_name IS NOT NULL);
CREATE INDEX events_lifecycle_host_schedule_idx ON public.events USING btree (host_id, scheduled_start_time) WHERE (archived_at IS NULL);
CREATE INDEX deals_client_idx ON public.deals USING btree (client_id, updated_at DESC) WHERE (client_id IS NOT NULL);
CREATE INDEX proposals_prospect_idx ON public.proposals USING btree (prospect_id, created_at DESC) WHERE (prospect_id IS NOT NULL);
CREATE INDEX final_certifications_pilot_invitation_idx ON public.final_production_certifications USING btree (pilot_portal_invitation_id) WHERE (pilot_portal_invitation_id IS NOT NULL);
CREATE UNIQUE INDEX deals_one_open_per_prospect_idx ON public.deals USING btree (prospect_id) WHERE ((prospect_id IS NOT NULL) AND (outcome = 'open'::text));
CREATE INDEX users_instance_id_idx ON auth.users USING btree (instance_id);
CREATE INDEX eddie_campaigns_signal_idx ON public.eddie_campaigns USING btree (signal_id);
CREATE INDEX clients_company_id_active_idx ON public.clients USING btree (company_id) WHERE ((status = 'active'::text) AND (company_id IS NOT NULL));
CREATE INDEX bookings_upcoming_idx ON public.bookings USING btree (starts_at) WHERE (status = ANY (ARRAY['held'::text, 'confirmed'::text]));
CREATE INDEX source_runs_open_idx ON public.source_runs USING btree (started_at) WHERE (status = 'started'::text);
CREATE INDEX leads_prospect_id_idx ON public.leads USING btree (prospect_id);
CREATE INDEX eddie_campaign_leads_idx ON public.leads USING btree (utm_campaign, utm_content) WHERE starts_with(utm_campaign, 'eddie_'::text);
CREATE INDEX companies_lifecycle_stage_idx ON public.companies USING btree (lifecycle_stage, updated_at DESC);
CREATE INDEX sales_response_drafts_lead_idx ON public.sales_response_drafts USING btree (lead_id, created_at DESC);
CREATE INDEX event_experience_proposals_event_id_idx ON public.event_experience_proposals USING btree (event_id, version DESC);
CREATE INDEX companies_normalized_name_idx ON public.companies USING btree (private.normalize_company_name(name));
CREATE INDEX deals_company_idx ON public.deals USING btree (company_id, updated_at DESC);
CREATE INDEX tasks_client_id_idx ON public.tasks USING btree (client_id);
CREATE INDEX outreach_drafts_source_run_id_idx ON public.outreach_drafts USING btree (source_run_id);
CREATE INDEX deals_open_stage_idx ON public.deals USING btree (stage, next_action_due_at NULLS FIRST) WHERE (outcome = 'open'::text);
CREATE UNIQUE INDEX recovery_token_idx ON auth.users USING btree (recovery_token) WHERE ((recovery_token)::text !~ '^[0-9 ]*$'::text);
CREATE INDEX final_certifications_pilot_client_idx ON public.final_production_certifications USING btree (pilot_client_id) WHERE (pilot_client_id IS NOT NULL);
CREATE INDEX final_certifications_pilot_lead_idx ON public.final_production_certifications USING btree (pilot_lead_id) WHERE (pilot_lead_id IS NOT NULL);
CREATE INDEX source_runs_recent_idx ON public.source_runs USING btree (run_type, created_at DESC);
CREATE INDEX sequence_enrollments_due_idx ON public.sequence_enrollments USING btree (next_action_at) WHERE (status = ANY (ARRAY['pending'::text, 'active'::text]));
CREATE INDEX clients_domain_idx ON public.clients USING btree (lower(domain)) WHERE (domain IS NOT NULL);
CREATE INDEX prospects_scoring_idx ON public.prospects USING btree (status, score DESC NULLS LAST, updated_at DESC);
CREATE INDEX outreach_drafts_campaign_idx ON public.outreach_drafts USING btree (campaign_id, status);
CREATE INDEX bookings_rescheduled_from_id_idx ON public.bookings USING btree (rescheduled_from_id);
CREATE INDEX users_instance_id_email_idx ON auth.users USING btree (instance_id, lower((email)::text));
CREATE INDEX client_contacts_client_id_idx ON public.client_contacts USING btree (client_id);
CREATE INDEX production_record_classifications_latest_idx ON public.production_record_classifications USING btree (record_type, record_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX confirmation_token_idx ON auth.users USING btree (confirmation_token) WHERE ((confirmation_token)::text !~ '^[0-9 ]*$'::text);
CREATE INDEX signals_company_strength_idx ON public.signals USING btree (company_id, strength DESC, observed_at DESC);
CREATE UNIQUE INDEX tasks_warm_relationship_source_key ON public.tasks USING btree (source) WHERE (source ~~ 'warm_relationship:%'::text);
CREATE INDEX proposals_deal_idx ON public.proposals USING btree (deal_id, created_at DESC);
CREATE INDEX idx_events_code ON public.events USING btree (code);
CREATE INDEX organic_opportunities_queue_idx ON public.organic_opportunities USING btree (status, intent_score DESC, discovered_at DESC);
CREATE INDEX deals_event_idx ON public.deals USING btree (event_id) WHERE (event_id IS NOT NULL);
CREATE INDEX tasks_open_due_idx ON public.tasks USING btree (due_at NULLS FIRST) WHERE (status = ANY (ARRAY['open'::text, 'in_progress'::text]));
CREATE INDEX leads_holiday_event_date_idx ON public.leads USING btree (preferred_event_date, created_at DESC) WHERE (lead_source = ANY (ARRAY['holiday_party_money_page'::text, 'year_end_celebration_page'::text, 'large_holiday_event_page'::text]));
CREATE INDEX sales_response_drafts_review_idx ON public.sales_response_drafts USING btree (status, created_at DESC);
CREATE INDEX bookings_booking_type_id_idx ON public.bookings USING btree (booking_type_id);
CREATE INDEX outreach_drafts_sequence_enrollment_id_idx ON public.outreach_drafts USING btree (sequence_enrollment_id);
CREATE UNIQUE INDEX messages_header_message_id_key ON public.messages USING btree (header_message_id) WHERE (header_message_id IS NOT NULL);
alter table "auth"."users" enable row level security;
alter table "public"."agent_log" enable row level security;
alter table "public"."booking_types" enable row level security;
alter table "public"."bookings" enable row level security;
alter table "public"."client_contacts" enable row level security;
alter table "public"."clients" enable row level security;
alter table "public"."companies" enable row level security;
alter table "public"."deals" enable row level security;
alter table "public"."eddie_campaigns" enable row level security;
alter table "public"."email_send_counters" enable row level security;
alter table "public"."event_experience_proposals" enable row level security;
alter table "public"."events" enable row level security;
alter table "public"."final_production_certifications" enable row level security;
alter table "public"."leads" enable row level security;
alter table "public"."marketing_email_attempts" enable row level security;
alter table "public"."messages" enable row level security;
alter table "public"."notification_deliveries" enable row level security;
alter table "public"."organic_opportunities" enable row level security;
alter table "public"."organic_sources" enable row level security;
alter table "public"."outreach_drafts" enable row level security;
alter table "public"."portal_invitations" enable row level security;
alter table "public"."production_record_classifications" enable row level security;
alter table "public"."proposals" enable row level security;
alter table "public"."prospects" enable row level security;
alter table "public"."sales_response_drafts" enable row level security;
alter table "public"."sequence_enrollments" enable row level security;
alter table "public"."sequence_steps" enable row level security;
alter table "public"."sequences" enable row level security;
alter table "public"."signals" enable row level security;
alter table "public"."source_runs" enable row level security;
alter table "public"."suppression_list" enable row level security;
alter table "public"."system_config" enable row level security;
alter table "public"."tasks" enable row level security;
alter table "public"."users" enable row level security;
alter table "public"."escalation_rules" enable row level security;
create view public.latest_production_record_classifications with(security_invoker=true) as  SELECT DISTINCT ON (record_type, record_id) record_type,
    record_id,
    classification,
    reason,
    actor,
    evidence,
    created_at AS classified_at
   FROM production_record_classifications
  ORDER BY record_type, record_id, created_at DESC, id DESC;
create view public.production_record_classification_status with(security_invoker=true) as  WITH lead_status AS (
         SELECT 'lead'::text AS record_type,
            l.id AS record_id,
                CASE
                    WHEN (l.context ->> 'synthetic_test'::text) = 'true'::text THEN 'test_qa'::text
                    WHEN NULLIF(l.context ->> 'certification_id'::text, ''::text) IS NOT NULL OR NULLIF(l.context ->> 'certification_run_id'::text, ''::text) IS NOT NULL THEN 'certification'::text
                    ELSE COALESCE(c.classification, 'production'::text)
                END AS classification,
                CASE
                    WHEN (l.context ->> 'synthetic_test'::text) = 'true'::text THEN 'synthetic_marker'::text
                    WHEN c.record_id IS NOT NULL THEN 'explicit'::text
                    ELSE 'inbound_submission'::text
                END AS classification_source,
            c.classified_at
           FROM leads l
             LEFT JOIN latest_production_record_classifications c ON c.record_type = 'lead'::text AND c.record_id = l.id
        ), prospect_lineage AS (
         SELECT l.prospect_id,
            s.classification
           FROM leads l
             JOIN lead_status s ON s.record_id = l.id
          WHERE l.prospect_id IS NOT NULL
        UNION
         SELECT b.prospect_id,
            s.classification
           FROM bookings b
             JOIN lead_status s ON s.record_id = b.lead_id
          WHERE b.prospect_id IS NOT NULL
        UNION
         SELECT b.prospect_id,
                CASE
                    WHEN (b.context ->> 'synthetic_test'::text) = 'true'::text THEN 'test_qa'::text
                    ELSE COALESCE(c.classification, 'production'::text)
                END AS "coalesce"
           FROM bookings b
             LEFT JOIN latest_production_record_classifications c ON c.record_type = 'booking'::text AND c.record_id = b.id
          WHERE b.lead_id IS NULL AND b.prospect_id IS NOT NULL AND b.source = 'book_page'::text AND b.confirmed_at IS NOT NULL AND b.google_event_id IS NOT NULL
        ), prospect_rollup AS (
         SELECT prospect_lineage.prospect_id,
            count(DISTINCT prospect_lineage.classification) AS classes,
            min(prospect_lineage.classification) AS only_class
           FROM prospect_lineage
          GROUP BY prospect_lineage.prospect_id
        ), prospect_status AS (
         SELECT 'prospect'::text AS record_type,
            p.id AS record_id,
                CASE
                    WHEN (p.metadata ->> 'synthetic_test'::text) = 'true'::text THEN 'test_qa'::text
                    WHEN c.record_id IS NOT NULL THEN c.classification
                    WHEN r.classes = 1 THEN r.only_class
                    WHEN r.classes > 1 THEN 'unresolved'::text
                    WHEN p.source = ANY (ARRAY['apollo'::text, 'research'::text, 'apify'::text]) THEN 'research_seed'::text
                    ELSE 'unresolved'::text
                END AS classification,
                CASE
                    WHEN c.record_id IS NOT NULL THEN 'explicit'::text
                    ELSE 'inquiry_lineage'::text
                END AS classification_source,
            c.classified_at
           FROM prospects p
             LEFT JOIN prospect_rollup r ON r.prospect_id = p.id
             LEFT JOIN latest_production_record_classifications c ON c.record_type = 'prospect'::text AND c.record_id = p.id
        ), booking_status AS (
         SELECT 'booking'::text AS record_type,
            b.id AS record_id,
                CASE
                    WHEN (b.context ->> 'synthetic_test'::text) = 'true'::text THEN 'test_qa'::text
                    WHEN l.classification IS NOT NULL AND l.classification <> 'production'::text THEN l.classification
                    WHEN p.classification IS NOT NULL AND p.classification <> 'production'::text THEN p.classification
                    ELSE COALESCE(c.classification, l.classification, p.classification, 'unresolved'::text)
                END AS classification,
                CASE
                    WHEN c.record_id IS NOT NULL THEN 'explicit'::text
                    ELSE 'inquiry_lineage'::text
                END AS classification_source,
            c.classified_at
           FROM bookings b
             LEFT JOIN lead_status l ON l.record_id = b.lead_id
             LEFT JOIN prospect_status p ON p.record_id = b.prospect_id
             LEFT JOIN latest_production_record_classifications c ON c.record_type = 'booking'::text AND c.record_id = b.id
        ), dependent_status AS (
         SELECT 'deal'::text AS record_type,
            d.id AS record_id,
                CASE
                    WHEN b.classification IS NOT NULL AND b.classification <> 'production'::text THEN b.classification
                    WHEN p.classification IS NOT NULL AND p.classification <> 'production'::text THEN p.classification
                    ELSE COALESCE(c.classification, p.classification, 'unresolved'::text)
                END AS classification,
                CASE
                    WHEN c.record_id IS NOT NULL THEN 'explicit'::text
                    ELSE 'prospect_lineage'::text
                END AS classification_source,
            c.classified_at
           FROM deals d
             LEFT JOIN prospect_status p ON p.record_id = d.prospect_id
             LEFT JOIN booking_status b ON d.stage_source = 'booking_confirmed'::text AND b.record_id::text = d.stage_source_id
             LEFT JOIN latest_production_record_classifications c ON c.record_type = 'deal'::text AND c.record_id = d.id
        UNION ALL
         SELECT 'task'::text,
            t.id,
                CASE
                    WHEN p.classification IS NOT NULL AND p.classification <> 'production'::text THEN p.classification
                    ELSE COALESCE(c.classification, p.classification,
                    CASE
                        WHEN t.prospect_id IS NULL THEN 'production'::text
                        ELSE 'unresolved'::text
                    END)
                END AS "coalesce",
                CASE
                    WHEN c.record_id IS NOT NULL THEN 'explicit'::text
                    ELSE 'prospect_lineage'::text
                END AS "case",
            c.classified_at
           FROM tasks t
             LEFT JOIN prospect_status p ON p.record_id = t.prospect_id
             LEFT JOIN latest_production_record_classifications c ON c.record_type = 'task'::text AND c.record_id = t.id
        UNION ALL
         SELECT 'client'::text,
            cl.id,
                CASE
                    WHEN p.classification IS NOT NULL AND p.classification <> 'production'::text THEN p.classification
                    ELSE COALESCE(c.classification, p.classification, 'unresolved'::text)
                END AS "coalesce",
                CASE
                    WHEN c.record_id IS NOT NULL THEN 'explicit'::text
                    ELSE 'prospect_lineage'::text
                END AS "case",
            c.classified_at
           FROM clients cl
             LEFT JOIN prospect_status p ON p.record_id = cl.primary_prospect_id
             LEFT JOIN latest_production_record_classifications c ON c.record_type = 'client'::text AND c.record_id = cl.id
        )
 SELECT lead_status.record_type,
    lead_status.record_id,
    lead_status.classification,
    lead_status.classification_source,
    lead_status.classified_at
   FROM lead_status
UNION ALL
 SELECT prospect_status.record_type,
    prospect_status.record_id,
    prospect_status.classification,
    prospect_status.classification_source,
    prospect_status.classified_at
   FROM prospect_status
UNION ALL
 SELECT booking_status.record_type,
    booking_status.record_id,
    booking_status.classification,
    booking_status.classification_source,
    booking_status.classified_at
   FROM booking_status
UNION ALL
 SELECT dependent_status.record_type,
    dependent_status.record_id,
    dependent_status.classification,
    dependent_status.classification_source,
    dependent_status.classified_at
   FROM dependent_status;
CREATE OR REPLACE FUNCTION public.eddie_reviewed_signal(p_signal_id uuid, p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.signals s where s.id=p_signal_id and s.company_id=p_company_id
    and s.reviewed_at is not null and s.reviewed_by is not null and s.intent_kind in ('direct_intent','company_activity')
    and s.source_url ~ '^https://' and s.observed_at<=now() and s.expires_at>now()
    and s.observed_at>=now()-interval '90 days')
$function$;

CREATE OR REPLACE FUNCTION automation.evaluate_phase4_escalation(p_text text DEFAULT ''::text, p_confidence numeric DEFAULT 1, p_opportunity_value numeric DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  with config as (
    select phase4_escalation_enabled
    from public.system_config
    where id = true
  ), matched as (
    select r.rule_key, r.description, r.priority
    from public.escalation_rules r, config c
    where c.phase4_escalation_enabled
      and r.active
      and (
        (r.match_type = 'keyword' and coalesce(p_text, '') ~* r.pattern)
        or (r.match_type = 'value_above' and coalesce(p_opportunity_value, 0) >= r.threshold)
        or (r.match_type = 'confidence_below' and coalesce(p_confidence, 0) < r.threshold)
      )
  )
  select jsonb_build_object(
    'escalate', exists(select 1 from matched),
    'reasons', coalesce((select jsonb_agg(to_jsonb(m)) from matched m), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION automation.evaluate_pipeline_draft()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  result jsonb;
  opportunity numeric := 0;
begin
  select case when coalesce(p.metadata->>'opportunity_value','') ~ '^\d+(\.\d+)?$'
    then (p.metadata->>'opportunity_value')::numeric else 0 end
  into opportunity from public.prospects p where p.id=new.prospect_id;
  result := automation.evaluate_phase4_escalation(new.subject || E'\n' || new.body_text, 1, opportunity);
  if coalesce((result->>'escalate')::boolean,false) then
    insert into public.tasks(prospect_id,title,description,priority,due_at,source,fingerprint)
    values (new.prospect_id,'Review escalated outreach draft',
      'The Phase 4 escalation engine flagged this pipeline draft: ' || (result->'reasons')::text,
      case when (result->'reasons')::text like '%"urgent"%' then 'urgent' else 'high' end,
      now(),'phase4_escalation','phase4:draft-escalation:' || new.id::text)
    on conflict (fingerprint) where fingerprint is not null do nothing;
    insert into public.agent_log(agent_name,action,outcome,prospect_id,decision)
    values ('phase4-escalation','evaluate_pipeline_draft','escalated',new.prospect_id,
      jsonb_build_object('draft_id',new.id,'engine_result',result,'send_enabled',false));
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION automation.guard_eddie_evidence_draft()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c public.eddie_campaigns%rowtype; p public.prospects%rowtype; domain text;
begin
  if new.campaign_id is null or new.status not in ('approved','sending') then return new; end if;
  select * into c from public.eddie_campaigns where id=new.campaign_id;
  select * into p from public.prospects where id=new.prospect_id;
  domain:=split_part(p.email_normalized,'@',2);
  if exists(select 1 from jsonb_array_elements_text(coalesce(c.targeting->'excluded_domains','[]')) x where domain=x or right(domain,length(x)+1)='.'||x) then
    raise exception 'Company is excluded by campaign settings';
  end if;
  if new.prompt_version='eddie-evidence-v1' then
    if (new.personalization_evidence->0->>'settings_version')::integer is distinct from c.settings_version
      or (new.signal_id is not null and not public.eddie_reviewed_signal(new.signal_id,p.company_id)) then
      raise exception 'Campaign settings or reviewed evidence changed; draft again';
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION automation.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION automation.handle_inbound_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare negative boolean; permanent_suppression boolean;
begin
  if new.direction<>'inbound' or new.prospect_id is null then return new; end if;
  negative:=new.classification in ('unsubscribe','not_interested','complaint','legal');
  -- Every reply stops cold outreach, even when classification is uncertain.
  update public.sequence_enrollments set status='stopped_reply',stopped_reason=coalesce(new.classification,'inbound_reply'),next_action_at=null,updated_at=now()
    where prospect_id=new.prospect_id and status in ('pending','active','paused');
  update public.outreach_drafts set status='rejected',approval_notes='Cold outreach stopped after inbound reply '||new.id,updated_at=now()
    where prospect_id=new.prospect_id and status in ('draft','review','approved','failed');
  update public.tasks set status='cancelled',updated_at=now()
    where prospect_id=new.prospect_id and status in ('open','in_progress') and fingerprint like 'holiday:followup:%';
  if negative then
    insert into public.suppression_list(email,reason,source,provider_event_id)
    select address,case when new.classification='unsubscribe' then 'unsubscribe' else 'manual' end,'gmail_reply:'||new.classification,new.provider_message_id
    from (select lower(trim(new.from_address)) address union select email_normalized from public.prospects where id=new.prospect_id) x
    where nullif(address,'') is not null on conflict(email_normalized) do nothing;
    update public.leads set unsubscribed=true,updated_at=now() where prospect_id=new.prospect_id;
  end if;
  select exists(select 1 from public.suppression_list s join public.prospects p on s.email_normalized=p.email_normalized where p.id=new.prospect_id) into permanent_suppression;
  update public.prospects set last_inbound_at=greatest(last_inbound_at,coalesce(new.received_at,new.created_at)),
    status=case when permanent_suppression or status='suppressed' then 'suppressed'
      when new.classification in ('interested','pricing_request','booking_request') then 'interested' else 'replied' end,updated_at=now() where id=new.prospect_id;
  insert into public.tasks(prospect_id,title,description,priority,due_at,assigned_to,source,fingerprint)
  values(new.prospect_id,case when negative then 'Review contact suppression' else 'Review reply: '||coalesce(new.subject,'(no subject)') end,
    'Classification: '||coalesce(new.classification,'unknown')||'. Cold follow-ups stopped. Read the customer message before choosing the next action.',
    case when new.classification in ('complaint','legal') then 'urgent' else 'high' end,
    now()+case when new.classification in ('interested','pricing_request','booking_request','unsubscribe','complaint','legal') then interval '15 minutes' else interval '2 hours' end,
    'michael','inbound_reply','inbound-reply-review:'||new.id)
  on conflict(fingerprint) where fingerprint is not null do nothing;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.begin_marketing_email_attempt(p_key text, p_kind text, p_source_id uuid, p_step_type text, p_message jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.marketing_email_attempts%rowtype; d public.outreach_drafts%rowtype;
  l public.leads%rowtype; p uuid;
begin
  if nullif(btrim(p_message->>'from'),'') is null or nullif(btrim(p_message->>'to'),'') is null
     or nullif(btrim(p_message->>'subject'),'') is null then raise exception 'Email snapshot required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('marketing-email:'||p_key,0));
  select * into a from public.marketing_email_attempts where idempotency_key=p_key for update;
  if a.id is not null and a.status<>'blocked' then
    return jsonb_build_object('allowed',false,'attempt_id',a.id,'status',a.status);
  end if;
  if p_kind='prospecting' then
    select * into d from public.outreach_drafts where id=p_source_id for update;
    if d.id is null or d.status<>'sending' or p_key<>'approved-outreach/'||d.id
      or d.subject is distinct from p_message->>'subject' or d.body_text is distinct from p_message->>'text'
      or not exists(select 1 from public.prospects where id=d.prospect_id and lower(email)=lower(p_message->>'to')) then
      raise exception 'Claimed outreach snapshot mismatch';
    end if;
    if d.sequence_enrollment_id is not null and not exists(select 1 from public.sequence_enrollments where id=d.sequence_enrollment_id and prospect_id=d.prospect_id and status='active' and current_step=d.sequence_step-1 and next_action_at<=now()) then
      raise exception 'Follow-up is stopped, out of order or not due';
    end if;
    p:=d.prospect_id;
    p_message:=p_message||jsonb_build_object('start_followups',(select sequence_followups_enabled from public.system_config where id=true));
  elsif p_kind='nurture' then
    select * into l from public.leads where id=p_source_id for update;
    if l.id is null or p_step_type not in ('nurture_day1','nurture_day3','nurture_day7','family_nurture_day2','family_nurture_day5','family_nurture_day10')
      or p_key<>'nurture/'||l.id||'/'||p_step_type or lower(l.email) is distinct from lower(p_message->>'to') then
      raise exception 'Nurture snapshot mismatch';
    end if;
    if exists(select 1 from public.notification_deliveries where lead_id=l.id and notification_type=p_step_type and status='sent') then
      return jsonb_build_object('allowed',false,'status','already_sent');
    end if;
    p:=l.prospect_id;
  else raise exception 'Unsupported email kind'; end if;
  if a.id is null then
    insert into public.marketing_email_attempts(idempotency_key,kind,source_id,step_type,prospect_id,message)
    values(p_key,p_kind,p_source_id,p_step_type,p,p_message) returning * into a;
  else
    if a.kind<>p_kind or a.source_id<>p_source_id or a.step_type is distinct from p_step_type then raise exception 'Attempt identity mismatch'; end if;
    update public.marketing_email_attempts set status='pending',message=p_message,last_error=null,updated_at=now() where id=a.id;
  end if;
  -- A durable task exists before any network call, including a worker crash or timeout.
  insert into public.tasks(prospect_id,title,description,priority,source,fingerprint,due_at)
  values(p,'Check marketing email delivery','Attempt '||a.id||'. Do not resend. Check provider receipt and repair history only.','high','marketing_email_reconciliation','marketing-email:'||a.id,now()+interval '15 minutes')
  on conflict (fingerprint) where fingerprint is not null do update set status='open',description=excluded.description,due_at=excluded.due_at,updated_at=now();
  return jsonb_build_object('allowed',true,'attempt_id',a.id,'status','pending');
end; $function$;

CREATE OR REPLACE FUNCTION public.claim_campaign_outreach()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.system_config%rowtype; r record; output jsonb:='[]';
begin
  perform pg_advisory_xact_lock(hashtextextended('campaign-outreach-claim',0));
  select * into cfg from public.system_config where id=true;
  if not cfg.master_enabled or not cfg.prospecting_enabled or cfg.outbound_mode<>'review' or cfg.outbound_auto_paused
    or not exists(select 1 from public.eddie_campaigns where id=cfg.active_sales_campaign_id and research_status='researching' and approved_at is not null)
    or not exists(select 1 from public.final_production_certifications where status='passed') then return output; end if;
  for r in select d.id,to_jsonb(d)||jsonb_build_object('prospects',to_jsonb(p)) item,p.company_id,p.email_normalized
    from public.outreach_drafts d join public.prospects p on p.id=d.prospect_id
    join public.production_record_classification_status c on c.record_type='prospect' and c.record_id=p.id and c.classification='production'
    where d.status='approved' and d.campaign_id=cfg.active_sales_campaign_id and d.approved_at is not null and d.approved_by is not null
      and not exists(select 1 from public.messages where prospect_id=p.id and direction='inbound')
      and not exists(select 1 from public.suppression_list where email_normalized=p.email_normalized)
    order by d.approved_at for update of d skip locked limit 1
  loop
    if exists(select 1 from public.outreach_drafts d join public.prospects p on p.id=d.prospect_id
      where d.status='sending' and (p.company_id=r.company_id or split_part(p.email_normalized,'@',2)=split_part(r.email_normalized,'@',2))) then continue; end if;
    update public.outreach_drafts set status='sending',updated_at=now() where id=r.id;
    output:=output||jsonb_build_array(r.item);
  end loop;
  return output;
end
$function$;

CREATE OR REPLACE FUNCTION public.finalize_marketing_email_attempt(p_attempt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.marketing_email_attempts%rowtype; d public.outreach_drafts%rowtype;
  e public.sequence_enrollments%rowtype; seq uuid; delay integer; followups boolean;
  enrollment uuid; stop_reason text;
begin
  select * into a from public.marketing_email_attempts where id=p_attempt_id for update;
  if a.id is null or a.status not in ('accepted','recorded') then raise exception 'Accepted receipt required'; end if;
  if a.status='recorded' then return jsonb_build_object('finalized',true,'duplicate',true); end if;
  perform pg_advisory_xact_lock(hashtextextended('resend-receipt:'||a.provider_message_id,0));
  if exists(select 1 from public.messages where provider='resend' and provider_message_id=a.provider_message_id)
    or exists(select 1 from public.proposals where provider_message_id=a.provider_message_id)
    or exists(select 1 from public.sales_response_drafts where provider_message_id=a.provider_message_id) then
    raise exception 'Provider receipt already belongs to another message';
  end if;
  if a.kind='prospecting' then
    select * into d from public.outreach_drafts where id=a.source_id for update;
    if d.id is null or d.subject is distinct from a.message->>'subject' or d.body_text is distinct from a.message->>'text'
      or d.prospect_id is distinct from a.prospect_id or d.status not in ('sending','failed') then raise exception 'Outreach changed after claim'; end if;
    enrollment:=d.sequence_enrollment_id;
    followups:=coalesce((a.message->>'start_followups')::boolean,false);
    if enrollment is null and followups then
      select id into seq from public.sequences where name='cold-outreach-followups-v1';
      if seq is not null then
        insert into public.sequence_enrollments(sequence_id,prospect_id,status,current_step)
        values(seq,a.prospect_id,'active',0) on conflict(sequence_id,prospect_id) do nothing;
        select id into enrollment from public.sequence_enrollments where sequence_id=seq and prospect_id=a.prospect_id;
      end if;
    end if;
    if enrollment is not null then
      select * into e from public.sequence_enrollments where id=enrollment for update;
      if e.prospect_id is distinct from a.prospect_id then raise exception 'Enrollment recipient mismatch'; end if;
      if e.status='active' then
        if exists(select 1 from public.suppression_list where email_normalized=lower(a.message->>'to')) then stop_reason:='suppressed';
        elsif exists(select 1 from public.messages where prospect_id=a.prospect_id and direction='inbound') then stop_reason:='reply';
        elsif exists(select 1 from public.prospects where id=a.prospect_id and status in ('converted','suppressed','not_interested','disqualified','booked','client','replied','unsubscribed','do_not_contact'))
          or exists(select 1 from public.bookings where prospect_id=a.prospect_id and (status in ('confirmed','completed') or (status in ('hold','held') and hold_expires_at>now()))) then stop_reason:='reply'; end if;
        if stop_reason is not null then
          update public.sequence_enrollments set status=case when stop_reason='suppressed' then 'stopped_suppressed' else 'stopped_reply' end,stopped_reason=stop_reason,next_action_at=null where id=e.id;
        elsif e.current_step=coalesce(d.sequence_step,1)-1 then
          select delay_minutes into delay from public.sequence_steps where sequence_id=e.sequence_id and step_number=coalesce(d.sequence_step,1)+1 and status='approved';
          update public.sequence_enrollments set current_step=coalesce(d.sequence_step,1),
            status=case when delay is not null then 'active'
              when coalesce(d.sequence_step,1)=1 or exists(select 1 from public.sequence_steps where sequence_id=e.sequence_id and step_number>coalesce(d.sequence_step,1)) then 'stopped_missing_step' else 'completed' end,
            stopped_reason=case when delay is null and (coalesce(d.sequence_step,1)=1 or exists(select 1 from public.sequence_steps where sequence_id=e.sequence_id and step_number>coalesce(d.sequence_step,1))) then 'sequence_step_missing' else null end,
            next_action_at=case when delay is not null then a.accepted_at+make_interval(mins=>delay) else null end where id=e.id;
        elsif d.sequence_step is not null then raise exception 'Sequence step changed after approval'; end if;
      end if;
    end if;
    if (followups and enrollment is null) or exists(select 1 from public.sequence_enrollments where id=enrollment and status='stopped_missing_step') then
      insert into public.tasks(prospect_id,title,description,priority,source,fingerprint)
      values(a.prospect_id,'Review missing follow-up setup','The email was accepted. Add or approve the missing sequence step before scheduling more follow-ups.','high','marketing_sequence_setup','marketing-sequence:'||a.id)
      on conflict(fingerprint) where fingerprint is not null do nothing;
    end if;
    update public.outreach_drafts set status='sent',sent_at=a.accepted_at,provider_message_id=a.provider_message_id,send_error=null,sequence_enrollment_id=enrollment where id=d.id;
    update public.prospects set last_outbound_at=greatest(last_outbound_at,a.accepted_at),status=case when status in ('new','researching','qualified') then 'contacted' else status end where id=a.prospect_id;
  else
    if exists(select 1 from public.notification_deliveries where lead_id=a.source_id and notification_type=a.step_type and status='sent' and provider_message_id is distinct from a.provider_message_id) then raise exception 'Nurture step already has another receipt'; end if;
    insert into public.notification_deliveries(lead_id,notification_type,status,provider_message_id,attempts,last_error)
    values(a.source_id,a.step_type,'sent',a.provider_message_id,1,null)
    on conflict(lead_id,notification_type) do update set status='sent',provider_message_id=excluded.provider_message_id,attempts=public.notification_deliveries.attempts+1,last_error=null,updated_at=now();
  end if;
  insert into public.messages(prospect_id,sequence_enrollment_id,direction,message_type,provider,provider_message_id,from_address,to_addresses,subject,body_text,body_html,status,sent_at)
  values(a.prospect_id,enrollment,'outbound',a.kind,'resend',a.provider_message_id,a.message->>'from',array[a.message->>'to'],a.message->>'subject',a.message->>'text',a.message->>'html','sent',a.accepted_at);
  update public.marketing_email_attempts set status='recorded',last_error=null,updated_at=now() where id=a.id;
  update public.tasks set status='completed',updated_at=now() where source='marketing_email_reconciliation' and fingerprint='marketing-email:'||a.id and status in ('open','in_progress');
  insert into public.agent_log(agent_name,action,outcome,prospect_id,decision)
  values('marketing-email','finalize_history','completed',a.prospect_id,jsonb_build_object('attempt_id',a.id,'provider_message_id',a.provider_message_id));
  return jsonb_build_object('finalized',true);
end; $function$;

CREATE OR REPLACE FUNCTION public.settle_marketing_email_attempt(p_attempt_id uuid, p_provider_message_id text, p_accepted_at timestamp with time zone, p_reserved boolean, p_error text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.marketing_email_attempts%rowtype; s text;
begin
  select * into a from public.marketing_email_attempts where id=p_attempt_id for update;
  if a.id is null then raise exception 'Attempt missing'; end if;
  if a.status in ('accepted','recorded') then
    if a.provider_message_id is distinct from p_provider_message_id then raise exception 'Receipt mismatch'; end if;
    return jsonb_build_object('status',a.status);
  end if;
  if nullif(btrim(p_provider_message_id),'') is not null then
    if p_accepted_at is null then raise exception 'Acceptance time required'; end if;
    s:='accepted';
  elsif not p_reserved then s:='blocked'; else s:='uncertain'; end if;
  update public.marketing_email_attempts set status=s,provider_message_id=p_provider_message_id,accepted_at=p_accepted_at,last_error=left(p_error,2000),updated_at=now() where id=a.id;
  if s='blocked' then
    update public.tasks set status='completed',updated_at=now() where source='marketing_email_reconciliation' and fingerprint='marketing-email:'||a.id;
    if a.kind='prospecting' then update public.outreach_drafts set status='approved',send_error=p_error where id=a.source_id and status='sending'; end if;
  end if;
  return jsonb_build_object('status',s);
end; $function$;

CREATE TRIGGER messages_handle_inbound AFTER INSERT ON public.messages FOR EACH ROW WHEN ((new.direction = 'inbound'::text)) EXECUTE FUNCTION automation.handle_inbound_message();
CREATE TRIGGER messages_touch_updated_at BEFORE UPDATE ON public.messages FOR EACH ROW EXECUTE FUNCTION automation.touch_updated_at();
CREATE TRIGGER eddie_evidence_draft_guard BEFORE INSERT OR UPDATE OF status, body_text, subject ON public.outreach_drafts FOR EACH ROW EXECUTE FUNCTION automation.guard_eddie_evidence_draft();
CREATE TRIGGER outreach_drafts_phase4_escalation AFTER INSERT OR UPDATE OF subject, body_text ON public.outreach_drafts FOR EACH ROW EXECUTE FUNCTION automation.evaluate_pipeline_draft();
CREATE TRIGGER outreach_drafts_touch_updated_at BEFORE UPDATE ON public.outreach_drafts FOR EACH ROW EXECUTE FUNCTION automation.touch_updated_at();
CREATE TRIGGER prospects_touch_updated_at BEFORE UPDATE ON public.prospects FOR EACH ROW EXECUTE FUNCTION automation.touch_updated_at();
CREATE TRIGGER sequence_enrollments_touch_updated_at BEFORE UPDATE ON public.sequence_enrollments FOR EACH ROW EXECUTE FUNCTION automation.touch_updated_at();
create policy "marketing_email_backend_only" on public."marketing_email_attempts" for ALL to "service_role" using (true) with check (true);
grant usage on schema public,automation to service_role;
grant select,insert,update,delete on all tables in schema public to service_role;
revoke all on all tables in schema public from anon,authenticated;
revoke all on function eddie_reviewed_signal(uuid,uuid) from public,anon,authenticated;
grant execute on function eddie_reviewed_signal(uuid,uuid) to service_role;
revoke all on function automation.evaluate_phase4_escalation(text,numeric,numeric) from public,anon,authenticated;
grant execute on function automation.evaluate_phase4_escalation(text,numeric,numeric) to service_role;
revoke all on function automation.evaluate_pipeline_draft() from public,anon,authenticated;
grant execute on function automation.evaluate_pipeline_draft() to service_role;
revoke all on function automation.guard_eddie_evidence_draft() from public,anon,authenticated;
grant execute on function automation.guard_eddie_evidence_draft() to service_role;
revoke all on function automation.touch_updated_at() from public,anon,authenticated;
grant execute on function automation.touch_updated_at() to service_role;
revoke all on function automation.handle_inbound_message() from public,anon,authenticated;
grant execute on function automation.handle_inbound_message() to service_role;
revoke all on function begin_marketing_email_attempt(text,text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function begin_marketing_email_attempt(text,text,uuid,text,jsonb) to service_role;
revoke all on function claim_campaign_outreach() from public,anon,authenticated;
grant execute on function claim_campaign_outreach() to service_role;
revoke all on function finalize_marketing_email_attempt(uuid) from public,anon,authenticated;
grant execute on function finalize_marketing_email_attempt(uuid) to service_role;
revoke all on function settle_marketing_email_attempt(uuid,text,timestamp with time zone,boolean,text) from public,anon,authenticated;
grant execute on function settle_marketing_email_attempt(uuid,text,timestamp with time zone,boolean,text) to service_role;

-- Preserve the captured trigger-function direct EXECUTE denial; trigger invocation is unchanged.
revoke execute on function automation.handle_inbound_message() from service_role;
