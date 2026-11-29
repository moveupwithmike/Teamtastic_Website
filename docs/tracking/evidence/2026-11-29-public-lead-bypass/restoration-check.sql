BEGIN;
-- CANDIDATE ONLY: do not apply until shared legacy lead callers are migrated.
-- Website /api/leads already validates Turnstile/rate limits and uses service credentials.
-- Legacy game-marketing direct inserts will fail after application; no gameplay/Host code changes.
-- Preserve authenticated staff's existing admin-only RLS and all service access.
DO $guard$
BEGIN
 IF md5((jsonb_build_object('table_acl',(select relacl from pg_class where oid='public.leads'::regclass),'column_acl',(select jsonb_agg(jsonb_build_object('column',attname,'acl',attacl)) from pg_attribute where attrelid='public.leads'::regclass and attnum>0 and not attisdropped and attacl is not null),'policies',(select jsonb_agg(to_jsonb(p) order by policyname) from pg_policies p where schemaname='public' and tablename='leads'),'rls',(select relrowsecurity from pg_class where oid='public.leads'::regclass)))::text) <> 'b4688615edd6b78417648b9fcbf1d06f' THEN
  RAISE EXCEPTION 'Lead access changed since review; refresh candidate before applying';
 END IF;
END $guard$;
DROP POLICY "Allow public submissions" ON public.leads;
REVOKE INSERT ON TABLE public.leads FROM anon;
DO $guard$ BEGIN
 ASSERT NOT has_table_privilege('anon','public.leads','INSERT'),'Candidate is not installed';
 ASSERT NOT EXISTS(select 1 from pg_policies where schemaname='public' and tablename='leads' and policyname='Allow public submissions'),'Public policy already exists';
END $guard$;
GRANT INSERT ON TABLE public.leads TO anon;
CREATE POLICY "Allow public submissions" ON public.leads FOR INSERT TO anon,authenticated
WITH CHECK (email IS NOT NULL AND name IS NOT NULL AND lead_source=ANY(ARRAY['discover_free_game','discover_live_host','free_games_live_host','live_host_enquiry','public_qr_code_maker','website','game_recap','event_closing_referral']::text[]));

DO $check$ BEGIN
 ASSERT md5((jsonb_build_object('table_acl',(select relacl from pg_class where oid='public.leads'::regclass),'column_acl',(select jsonb_agg(jsonb_build_object('column',attname,'acl',attacl)) from pg_attribute where attrelid='public.leads'::regclass and attnum>0 and not attisdropped and attacl is not null),'policies',(select jsonb_agg(to_jsonb(p) order by policyname) from pg_policies p where schemaname='public' and tablename='leads'),'rls',(select relrowsecurity from pg_class where oid='public.leads'::regclass)))::text)='b4688615edd6b78417648b9fcbf1d06f','Exact original ACL/policy not restored';
 ASSERT has_table_privilege('anon','public.leads','INSERT'),'Original anon privilege not restored';
 ASSERT EXISTS(select 1 from pg_policies where schemaname='public' and tablename='leads' and policyname='Allow public submissions'),'Original policy not restored';
END $check$;
ROLLBACK;
SELECT true as candidate_and_exact_policy_restore_rehearsed_in_rollback;
