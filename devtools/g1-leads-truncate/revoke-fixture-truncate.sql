-- LOCAL-ONLY G1 CANDIDATE. Never install in a hosted/shared database.
BEGIN;
DO $g1$
BEGIN
 IF current_database() !~ '^eddy_evidence_p2a_[0-9_]+$'
    OR current_setting('cluster_name') !~ '^eddy-p2c-infra-[0-9]+_[0-9a-f]+$' THEN
  RAISE EXCEPTION 'G1 requires the owned isolated fixture cluster/database';
 END IF;
 IF to_regclass('public.leads') IS NULL THEN RAISE EXCEPTION 'G1 fixture missing'; END IF;
 IF obj_description('public.leads'::regclass,'pg_class') IS DISTINCT FROM 'G1_DISPOSABLE_FIXTURE_v1'
    OR NOT (select relrowsecurity from pg_class where oid='public.leads'::regclass) THEN
  RAISE EXCEPTION 'G1 fixture marker or RLS changed';
 END IF;
 IF NOT EXISTS(select 1 from pg_roles where rolname='authenticated' and not rolcanlogin and not rolsuper and not rolbypassrls) THEN
  RAISE EXCEPTION 'G1 role baseline changed';
 END IF;
 IF EXISTS(select 1 from (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('REFERENCES'),('TRIGGER'),('MAINTAIN')) p(privilege)
     where not has_table_privilege('authenticated','public.leads',p.privilege)) THEN
  RAISE EXCEPTION 'G1 non-target authenticated permission baseline changed';
 END IF;
 IF EXISTS(select 1 from (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN')) p(privilege)
     where has_table_privilege('anon','public.leads',p.privilege) or not has_table_privilege('service_role','public.leads',p.privilege)) THEN
  RAISE EXCEPTION 'G1 anon/service baseline or PUBLIC path changed';
 END IF;
END $g1$;
REVOKE TRUNCATE ON TABLE public.leads FROM authenticated;
DO $g1$
BEGIN
 IF has_table_privilege('authenticated','public.leads','TRUNCATE') THEN
  RAISE EXCEPTION 'G1 alternate privilege path remains; no broader revoke authorized';
 END IF;
END $g1$;
COMMIT;
