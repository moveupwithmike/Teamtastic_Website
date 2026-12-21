BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='10s';
SET LOCAL lock_timeout='1s';
SET LOCAL search_path=pg_catalog;
WITH deps AS (
 SELECT d.* FROM pg_catalog.pg_depend d
 WHERE d.refclassid='pg_catalog.pg_class'::regclass AND d.refobjid=to_regclass('public.leads')
), grouped AS (
 SELECT classid::regclass::text AS dependent_catalog,deptype::text AS dependency_type,count(*) AS dependency_edges
 FROM deps GROUP BY classid,deptype
), shared AS (
 SELECT d.deptype::text AS type,CASE WHEN r.rolname IN('authenticated','anon','service_role','postgres') THEN r.rolname::text ELSE 'other-role' END AS role,count(*) AS edges
 FROM pg_catalog.pg_shdepend d LEFT JOIN pg_catalog.pg_roles r ON r.oid=d.refobjid
 WHERE d.classid='pg_catalog.pg_class'::regclass AND d.objid=to_regclass('public.leads')
 AND d.dbid=(SELECT oid FROM pg_catalog.pg_database WHERE datname=current_database())
 GROUP BY d.deptype,CASE WHEN r.rolname IN('authenticated','anon','service_role','postgres') THEN r.rolname::text ELSE 'other-role' END
), hooks AS (
 SELECT e.oid,e.evtevent,e.evtenabled,e.evttags,e.evtfoid,e.evtowner FROM pg_catalog.pg_event_trigger e
 WHERE e.evtenabled<>'D' AND e.evtevent IN('ddl_command_start','ddl_command_end')
 AND (e.evttags IS NULL OR cardinality(e.evttags)=0 OR 'REVOKE'=ANY(e.evttags))
)
SELECT jsonb_build_object(
 'read_only',current_setting('transaction_read_only'),
 'target_exists',to_regclass('public.leads') IS NOT NULL,
 'target_dependency_summary',COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY dependent_catalog,dependency_type) FROM grouped x),'[]'::jsonb),
 'target_dependency_digest',(SELECT md5(COALESCE(jsonb_agg(to_jsonb(d) ORDER BY classid,objid,objsubid,refobjsubid,deptype),'[]'::jsonb)::text) FROM deps d),
 'shared_role_summary',COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY role,type) FROM shared s),'[]'::jsonb),
 'potential_revoke_ddl_hooks',(SELECT count(*) FROM hooks),
 'potential_revoke_ddl_hook_metadata_digest',(SELECT md5(COALESCE(jsonb_agg(to_jsonb(h) ORDER BY oid),'[]'::jsonb)::text) FROM hooks h),
 'target_waiting_locks',(SELECT count(*) FROM pg_catalog.pg_locks WHERE relation=to_regclass('public.leads') AND NOT granted),
 'retained_metadata_rows',1+(SELECT count(*) FROM grouped)+(SELECT count(*) FROM shared)
) AS g1_dependency_metadata;
COMMIT;
