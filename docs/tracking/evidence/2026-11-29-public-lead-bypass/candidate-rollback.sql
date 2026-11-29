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

DO $checks$
DECLARE denied boolean; source text; admin_id uuid; qa_id uuid := 'd4bfd73d-7a6a-47d6-a450-0733844e5965';
BEGIN
 ASSERT NOT has_table_privilege('anon','public.leads','INSERT'),'anon INSERT remains';
 ASSERT has_table_privilege('service_role','public.leads','INSERT'),'server INSERT removed';
 ASSERT has_table_privilege('authenticated','public.leads','INSERT'),'staff grant removed';
 ASSERT NOT EXISTS(select 1 from pg_policies where schemaname='public' and tablename='leads' and policyname='Allow public submissions'),'public policy remains';
 ASSERT EXISTS(select 1 from public.users where id=qa_id and role='client'),'QA ordinary identity changed';
 select id into admin_id from public.users where role='admin' and active order by id limit 1;
 ASSERT admin_id IS NOT NULL,'No active staff fixture';
 FOR source IN SELECT unnest(ARRAY['discover_free_game','discover_live_host','free_games_live_host','live_host_enquiry','public_qr_code_maker','website','game_recap','event_closing_referral']) LOOP
  EXECUTE 'SET LOCAL ROLE anon';
  denied:=false;
  BEGIN
   INSERT INTO public.leads(name,email,lead_source,submission_id) VALUES('EDDY QA blocked direct submit','eddy-denied@example.invalid',source,'f0001129-7960-4000-8000-000000000001');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  EXECUTE 'RESET ROLE';ASSERT denied,'anon source accepted';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',qa_id,'role','authenticated')::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';denied:=false;
  BEGIN
   INSERT INTO public.leads(name,email,lead_source,submission_id) VALUES('EDDY QA blocked direct submit','eddy-denied@example.invalid',source,'f0001129-7960-4000-8000-000000000001');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  EXECUTE 'RESET ROLE';ASSERT denied,'ordinary client source accepted';
 END LOOP;
 -- Anonymous Auth users have the authenticated role too; no admin profile/ownership.
 perform set_config('request.jwt.claims','{"sub":"f0001129-7960-4000-8000-000000000002","role":"authenticated","is_anonymous":true}',true);
 EXECUTE 'SET LOCAL ROLE authenticated';denied:=false;
 BEGIN
  INSERT INTO public.leads(name,email,lead_source) VALUES('EDDY QA guest denied','eddy-denied@example.invalid','website');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 EXECUTE 'RESET ROLE';ASSERT denied,'guest accepted';
 -- EXPLAIN plans permitted writes without executing any row/notification trigger.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 EXECUTE $$EXPLAIN INSERT INTO public.leads(name,email,lead_source) VALUES('EDDY QA plan only','eddy-plan@example.invalid','website')$$;
 EXECUTE 'RESET ROLE';
 perform set_config('request.jwt.claims','{"role":"service_role"}',true);
 EXECUTE 'SET LOCAL ROLE service_role';
 EXECUTE $$EXPLAIN INSERT INTO public.leads(name,email,lead_source) VALUES('EDDY QA plan only','eddy-plan@example.invalid','event_quiz')$$;
 EXECUTE 'RESET ROLE';
 ASSERT NOT EXISTS(select 1 from public.leads where submission_id='f0001129-7960-4000-8000-000000000001'),'denied lead persisted';
 ASSERT (select md5(to_jsonb(c)::text) from public.system_config c)='4617c509402c783d6e8874929f128cfb','controls changed';
END $checks$;
ROLLBACK;
SELECT md5((jsonb_build_object('table_acl',(select relacl from pg_class where oid='public.leads'::regclass),'column_acl',(select jsonb_agg(jsonb_build_object('column',attname,'acl',attacl)) from pg_attribute where attrelid='public.leads'::regclass and attnum>0 and not attisdropped and attacl is not null),'policies',(select jsonb_agg(to_jsonb(p) order by policyname) from pg_policies p where schemaname='public' and tablename='leads'),'rls',(select relrowsecurity from pg_class where oid='public.leads'::regclass)))::text)='b4688615edd6b78417648b9fcbf1d06f' as original_permissions_restored,
 (select md5(to_jsonb(c)::text) from public.system_config c)='4617c509402c783d6e8874929f128cfb' as controls_unchanged,
 NOT EXISTS(select 1 from public.leads where submission_id='f0001129-7960-4000-8000-000000000001') as no_lead_created;
