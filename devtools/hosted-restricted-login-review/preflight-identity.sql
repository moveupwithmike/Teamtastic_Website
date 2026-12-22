BEGIN READ ONLY;
SET LOCAL statement_timeout='5s';
SET LOCAL lock_timeout='500ms';
SELECT jsonb_build_object(
 'checked_at',clock_timestamp(),'database',current_database(),'session_user',session_user,'current_user',current_user,
 'server_version_num',current_setting('server_version_num'),'cluster_name',current_setting('cluster_name'),
 'read_only',current_setting('transaction_read_only'),
 'installer', (select to_jsonb(r)-'rolpassword' from pg_roles r where rolname=current_user),
 'new_roles',(select coalesce(jsonb_agg(jsonb_build_object('name',rolname,'login',rolcanlogin,'super',rolsuper,'bypass',rolbypassrls)), '[]') from pg_roles where rolname in ('eddy_handoff_login','eddy_handoff_executor')),
 'new_schema',to_regnamespace('eddy_handoff_private') is not null,
 'new_table',to_regclass('public.marketing_email_handoff_claims') is not null,
 'new_functions',(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='public' and p.proname in ('prepare_marketing_email_handoff','lock_marketing_email_handoff','marketing_handoff_stop_reason')) or(n.nspname='automation' and p.proname='lock_marketing_stop_writer')),
 'new_triggers',(select count(*) from pg_trigger where not tgisinternal and tgname in ('messages_marketing_handoff_stop','suppression_marketing_handoff_stop')),
 'max_connections',current_setting('max_connections'),
 'sessions',(select jsonb_build_object('total',count(*),'idle_in_transaction',count(*) filter(where state='idle in transaction'),'waiting_lock',count(*) filter(where wait_event_type='Lock')) from pg_stat_activity where datname=current_database()),
 'exposure_setting',current_setting('pgrst.db_schemas',true),
 'public_schema_acl',(select nspacl::text from pg_namespace where nspname='public'),
 'public_definer_surface',(select jsonb_build_object('count',count(*),'public_schema_count',count(*) filter(where n.nspname='public')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prosecdef and n.nspname not in ('pg_catalog','information_schema') and exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE') and exists(select 1 from aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a where a.grantee=0 and a.privilege_type='USAGE'))
) AS metadata;
COMMIT;
