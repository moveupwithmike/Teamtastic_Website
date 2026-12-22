BEGIN READ ONLY;
SET LOCAL statement_timeout='8s';
SET LOCAL lock_timeout='500ms';
WITH routines AS (
 SELECT p.oid,p.proname,n.nspname,p.proowner,p.prosecdef,p.prokind,p.proacl,p.proconfig,
 md5(pg_get_functiondef(p.oid)) source_hash,
 p.prosrc ~* 'net[[:space:]]*\.[[:space:]]*(http_get|http_post|http_delete|_http_response|http_request_queue|worker_restart)' lexical_net,
 p.prosrc ~* '\mexecute\M' dynamic_sql
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND p.prokind IN ('f','p')
), callers AS(SELECT * FROM routines WHERE lexical_net AND nspname<>'net')
SELECT jsonb_build_object(
 'checked_at',clock_timestamp(),'read_only',current_setting('transaction_read_only'),
 'extension',(SELECT jsonb_build_object('name',e.extname,'version',e.extversion,'owner',pg_get_userbyid(e.extowner),'schema',n.nspname,'relocatable',e.extrelocatable) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pg_net'),
 'net_schema',(SELECT jsonb_build_object('owner',pg_get_userbyid(nspowner),'acl',nspacl::text,'installer_usage_grant_option',has_schema_privilege(current_user,oid,'USAGE WITH GRANT OPTION'),'installer_can_set_owner',pg_has_role(current_user,nspowner,'SET')) FROM pg_namespace WHERE nspname='net'),
 'roles',(SELECT jsonb_agg(jsonb_build_object('name',rolname,'login',rolcanlogin,'inherit',rolinherit,'super',rolsuper,'bypass',rolbypassrls,'net_usage',has_schema_privilege(oid,'net','USAGE')) ORDER BY rolname) FROM pg_roles),
 'memberships',(SELECT jsonb_agg(jsonb_build_object('role',parent.rolname,'member',member.rolname,'grantor',grantor.rolname,'admin',m.admin_option,'inherit',m.inherit_option,'set',m.set_option) ORDER BY parent.rolname,member.rolname,grantor.rolname) FROM pg_auth_members m JOIN pg_roles parent ON parent.oid=m.roleid JOIN pg_roles member ON member.oid=m.member JOIN pg_roles grantor ON grantor.oid=m.grantor),
 'net_functions',(SELECT jsonb_agg(jsonb_build_object('signature',r.oid::regprocedure::text,'owner',pg_get_userbyid(r.proowner),'definer',r.prosecdef,'acl',coalesce(r.proacl,acldefault('f',r.proowner))::text,'config',r.proconfig,'source_hash',r.source_hash,'installer_execute_grant_option',has_function_privilege(current_user,r.oid,'EXECUTE WITH GRANT OPTION')) ORDER BY r.oid::regprocedure::text) FROM routines r WHERE r.nspname='net'),
 'net_relations',(SELECT jsonb_agg(jsonb_build_object('name',c.relname,'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),'acl',c.relacl::text,'rls',c.relrowsecurity) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='net' AND c.relkind IN ('r','S')),
 'lexical_callers',(SELECT jsonb_agg(jsonb_build_object('signature',c.oid::regprocedure::text,'schema',c.nspname,'owner',pg_get_userbyid(c.proowner),'definer',c.prosecdef,'acl',coalesce(c.proacl,acldefault('f',c.proowner))::text,'dynamic_sql',c.dynamic_sql,'source_hash',c.source_hash) ORDER BY c.oid::regprocedure::text) FROM callers c),
 'caller_triggers',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'table',t.relname,'trigger',g.tgname,'enabled',g.tgenabled,'function',g.tgfoid::regprocedure::text,'owner',pg_get_userbyid(t.relowner)) ORDER BY n.nspname,t.relname,g.tgname) FROM pg_trigger g JOIN pg_class t ON t.oid=g.tgrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE g.tgfoid IN(SELECT oid FROM callers) AND NOT g.tgisinternal),
 'jobs',(SELECT jsonb_agg(jsonb_build_object('id',j.jobid,'name',j.jobname,'active',j.active,'schedule',j.schedule,'username',j.username,'database',j.database,'command_hash',md5(j.command),'direct_net',j.command ~* 'net[[:space:]]*\.[[:space:]]*(http_get|http_post|http_delete|_http_response|http_request_queue|worker_restart)','matched_caller_names',(SELECT coalesce(jsonb_agg(c.oid::regprocedure::text ORDER BY c.oid::regprocedure::text),'[]') FROM callers c WHERE strpos(lower(j.command),lower(c.proname))>0)) ORDER BY j.jobid) FROM cron.job j),
 'catalog_dependencies',(SELECT jsonb_agg(jsonb_build_object('dependent_class',d.classid::regclass::text,'dependent',pg_describe_object(d.classid,d.objid,d.objsubid),'referenced_class',d.refclassid::regclass::text,'referenced',pg_describe_object(d.refclassid,d.refobjid,d.refobjsubid),'type',d.deptype) ORDER BY d.classid,d.objid,d.refclassid,d.refobjid) FROM pg_depend d WHERE (d.refclassid='pg_proc'::regclass AND d.refobjid IN(SELECT oid FROM routines WHERE nspname='net')) OR(d.refclassid='pg_class'::regclass AND d.refobjid IN(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='net'))),
 'worker_role_settings',jsonb_build_object('username',current_setting('pg_net.username',true),'database',current_setting('pg_net.database_name',true)),
 'new_handoff_roles',(SELECT count(*) FROM pg_roles WHERE rolname IN('eddy_handoff_login','eddy_handoff_executor'))
) metadata;
COMMIT;
