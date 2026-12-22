BEGIN READ ONLY; SET LOCAL statement_timeout='8s';
WITH refs AS(
 SELECT p.oid,p.proname,n.nspname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname NOT IN('pg_catalog','information_schema','net') AND p.prokind IN('f','p') AND p.prosrc ~* 'net[[:space:]]*\.[[:space:]]*(http_get|http_post|http_delete|_http_response|http_request_queue|worker_restart)'
)
SELECT jsonb_build_object(
'event_triggers',(SELECT jsonb_agg(jsonb_build_object('name',e.evtname,'event',e.evtevent,'enabled',e.evtenabled,'tags',e.evttags,'owner',pg_get_userbyid(e.evtowner),'function',e.evtfoid::regprocedure::text,'definer',p.prosecdef,'source_hash',md5(pg_get_functiondef(p.oid))) ORDER BY e.evtname) FROM pg_event_trigger e JOIN pg_proc p ON p.oid=e.evtfoid WHERE e.evtfoid IN(SELECT oid FROM refs)),
'grant_helper_flags',(SELECT jsonb_build_object('signature',p.oid::regprocedure::text,'mentions_public',position('PUBLIC' IN upper(p.prosrc))>0,'mentions_grant',position('GRANT' IN upper(p.prosrc))>0,'mentions_schema_usage',upper(p.prosrc) LIKE '%USAGE%SCHEMA%NET%','dynamic_sql',p.prosrc ~* '\mEXECUTE\M','source_hash',md5(pg_get_functiondef(p.oid))) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='extensions' AND p.proname='grant_pg_net_access'),
'indirect_lexical_candidates',(SELECT jsonb_agg(jsonb_build_object('caller',p.oid::regprocedure::text,'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,'references',r.oid::regprocedure::text,'source_hash',md5(pg_get_functiondef(p.oid))) ORDER BY p.oid::regprocedure::text,r.oid::regprocedure::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN refs r ON p.oid<>r.oid AND strpos(lower(p.prosrc),lower(r.proname))>0 WHERE p.prokind IN('f','p') AND n.nspname NOT IN('pg_catalog','information_schema','net')),
'net_member_objects',(SELECT jsonb_agg(jsonb_build_object('class',d.classid::regclass::text,'object',pg_describe_object(d.classid,d.objid,d.objsubid)) ORDER BY d.classid,d.objid) FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid WHERE d.refclassid='pg_extension'::regclass AND e.extname='pg_net' AND d.deptype='e'),
'cron_background_workers',current_setting('cron.use_background_workers',true)
) metadata; COMMIT;
