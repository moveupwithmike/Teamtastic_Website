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
