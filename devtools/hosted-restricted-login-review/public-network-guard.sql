-- REVIEW UNIT: metadata-only assertion. No HTTP functions or queue rows queried.
DO $network_guard$
BEGIN
 IF EXISTS(
   SELECT 1 FROM pg_namespace n
   WHERE n.nspname='net'
     AND EXISTS(SELECT 1 FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a WHERE a.grantee=0 AND a.privilege_type='USAGE')
     AND (
       EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.pronamespace=n.oid AND p.proname IN ('http_get','http_post','http_delete') AND a.grantee=0 AND a.privilege_type='EXECUTE')
       OR EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE c.relnamespace=n.oid AND c.relname IN ('http_request_queue','_http_response') AND a.grantee=0 AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE'))
     )
 ) THEN
   RAISE insufficient_privilege USING MESSAGE='BLOCKED_PUBLIC_NETWORK_AUTHORITY: no dedicated handoff login may be created under this baseline';
 END IF;
END;
$network_guard$;
