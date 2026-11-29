-- Exact restoration of the candidate only; not a general permissions reset.
BEGIN;
DO $guard$ BEGIN
 ASSERT NOT has_table_privilege('anon','public.leads','INSERT'),'Candidate is not installed';
 ASSERT NOT EXISTS(select 1 from pg_policies where schemaname='public' and tablename='leads' and policyname='Allow public submissions'),'Public policy already exists';
END $guard$;
GRANT INSERT ON TABLE public.leads TO anon;
CREATE POLICY "Allow public submissions" ON public.leads FOR INSERT TO anon,authenticated
WITH CHECK (email IS NOT NULL AND name IS NOT NULL AND lead_source=ANY(ARRAY['discover_free_game','discover_live_host','free_games_live_host','live_host_enquiry','public_qr_code_maker','website','game_recap','event_closing_referral']::text[]));
COMMIT;
