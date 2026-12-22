// Local permission model only. All net routines are inert stand-ins; no extension/HTTP.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {openOwnedCluster} from '../qa-owned-postgres/owned-cluster.mjs';
const root=new URL('../../',import.meta.url),out=process.argv[2];
if(!out)throw Error('Unused evidence path required');
try{await readFile(out);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
const sourcePaths=['docs/tracking/evidence/pg-net-dependency-review/BASELINE.json','docs/tracking/evidence/pg-net-dependency-review/PROPOSED_PERMISSION_TRANSITION.json','vercel.json'];
const sourceBytes=await Promise.all(sourcePaths.map(p=>readFile(new URL(p,root))));
const hashes=Object.fromEntries(sourcePaths.map((p,i)=>[p,createHash('sha256').update(sourceBytes[i]).digest('hex')]));
const baseline=JSON.parse(sourceBytes[0]),plan=JSON.parse(sourceBytes[1]);
assert.equal(baseline.roles.length,32);assert.equal(plan.objects.length,16);
assert.deepEqual(baseline.roles.map(r=>r.name),plan.existing_principals_to_preserve);
const qi=s=>'"'+s.replaceAll('"','""')+'"',ql=s=>"'"+s.replaceAll("'","''")+"'";
// Native predefined roles retain their PostgreSQL semantics. Other names are aliases
// so the private cluster's bootstrap superuser/installer are never modified.
const mapped=n=>n.startsWith('pg_')?n:'qa_net_'+n;
const roleList=baseline.roles.map(r=>mapped(r.name));
const objects=plan.objects;
const owner=mapped('supabase_admin');
const objectClause=o=>o.kind==='schema'?'SCHEMA net':`${o.kind.toUpperCase()} ${o.name}`;
const checks=[],result={status:'running',scope:'isolated inert pg_net ACL model; NOT extension/runtime/hosted compatibility',source_hashes:hashes,checks,role_mapping:baseline.roles.map(r=>({captured:r.name,local:mapped(r.name)})),limitations:['Native predefined role grantors are local bootstrap postgres, not managed supabase_admin. Membership flags/effective reachability are checked; grantor provenance is not a hosted replay.','Only captured login/super/bypass/inherit attributes are modeled; other hosted role attributes were not in the frozen role projection.','No pg_net extension, platform hook, worker, job, trigger, HTTP operation or hosted source body executed.','No fresh hosted baseline/control check; saved metadata only. Managed-owner feasibility, lifecycle persistence, Stage C broker replay and hosted approval remain outstanding.'],provider_calls:0,hosted_calls:0};
globalThis.fetch=()=>{throw Error('Network/provider calls forbidden');};
let owned;
const record=(name,detail={})=>{checks.push({name,status:'PASS',...detail});console.log('PASS '+name);};
const catalog=`SELECT jsonb_build_object(
 'version',current_setting('server_version'),
 'database_owner',(select datdba from pg_database where datname=current_database()),
 'roles',(select jsonb_agg(jsonb_build_array(oid,rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(roleid,member,grantor,admin_option,inherit_option,set_option) order by roleid,member,grantor) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(oid,nspname,nspowner,nspacl::text) order by nspname) from pg_namespace where nspname='net'),
 'functions',(select jsonb_agg(jsonb_build_array(p.oid,p.oid::regprocedure::text,p.proowner,p.proacl::text,md5(pg_get_functiondef(p.oid))) order by p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='net'),
 'relations',(select jsonb_agg(jsonb_build_array(c.oid,c.relname,c.relowner,c.relkind,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity) order by c.oid) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='net'))`;
const privileges=o=>o.kind==='schema'?['USAGE','CREATE']:o.kind==='function'?['EXECUTE']:o.preserve_public_privileges;
const matrixSql=roles=>`SELECT jsonb_agg(x order by x->>0,x->>1,x->>2,x->>3) FROM (${roles.flatMap(r=>objects.flatMap(o=>privileges(o).flatMap(p=>[false,true].map(grant=>{
 const fn={schema:'has_schema_privilege',function:'has_function_privilege',table:'has_table_privilege',sequence:'has_sequence_privilege'}[o.kind];
 return `SELECT jsonb_build_array(${ql(r)},${ql(o.name)},${ql(p)},${grant},${fn}(${ql(r)},${ql(o.name)},${ql(p+(grant?' WITH GRANT OPTION':''))})) AS x`;
})))).join(' UNION ALL ')}) q`;
const reachSql=`SELECT jsonb_agg(jsonb_build_array(a,b,pg_has_role(a,b,'MEMBER'),pg_has_role(a,b,'USAGE'),pg_has_role(a,b,'SET')) order by a,b) FROM unnest(ARRAY[${roleList.map(ql)}]::text[]) a CROSS JOIN unnest(ARRAY[${roleList.map(ql)}]::text[]) b`;
const aclSql=`SELECT jsonb_agg(x order by x) FROM (
 SELECT jsonb_build_array('schema','net',a.grantor::regrole::text,case when a.grantee=0 then 'PUBLIC' else a.grantee::regrole::text end,a.privilege_type,a.is_grantable) x FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a WHERE n.nspname='net'
 UNION ALL SELECT jsonb_build_array('function',p.oid::regprocedure::text,a.grantor::regrole::text,case when a.grantee=0 then 'PUBLIC' else a.grantee::regrole::text end,a.privilege_type,a.is_grantable) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE n.nspname='net'
 UNION ALL SELECT jsonb_build_array(case when c.relkind='S' then 'sequence' else 'table' end,'net.'||c.relname,a.grantor::regrole::text,case when a.grantee=0 then 'PUBLIC' else a.grantee::regrole::text end,a.privilege_type,a.is_grantable) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(c.relacl) a WHERE n.nspname='net') q`;
const failure=(code,marker)=>e=>e.exit_code===3&&new RegExp(code).test(e.stderr||'')&&(!marker||(e.stderr||'').includes(marker));
try{
 owned=await openOwnedCluster({container:'supabase_db_teamtastic-r1-qa-p5z9cjbi',onEvidence:e=>result.lifecycle=e});await owned.createDatabase();await owned.verify();
 const sql=text=>owned.cluster.sql(text,{database:owned.database,admin:true});
 const json=async text=>JSON.parse(await sql(text));
 const setup=[];
 for(const r of baseline.roles.filter(r=>!r.name.startsWith('pg_')))setup.push(`CREATE ROLE ${qi(mapped(r.name))} ${r.login?'LOGIN':'NOLOGIN'} ${r.super?'SUPERUSER':'NOSUPERUSER'} ${r.bypass?'BYPASSRLS':'NOBYPASSRLS'} ${r.inherit?'INHERIT':'NOINHERIT'};`);
 // Native built-in memberships already exist. Model captured non-native edges only.
 setup.push(`SET ROLE ${qi(owner)};`);
 for(const m of baseline.memberships.filter(m=>!m.member.startsWith('pg_')))setup.push(`GRANT ${qi(mapped(m.role))} TO ${qi(mapped(m.member))} WITH ADMIN ${m.admin}, INHERIT ${m.inherit}, SET ${m.set};`);
 setup.push('RESET ROLE;',`ALTER DATABASE ${qi(owned.database)} OWNER TO ${qi(mapped('postgres'))};`,`SET ROLE ${qi(owner)};CREATE SCHEMA net;GRANT USAGE ON SCHEMA net TO PUBLIC;`);
 for(const r of ['supabase_functions_admin','postgres','anon','authenticated','service_role'])setup.push(`GRANT USAGE ON SCHEMA net TO ${qi(mapped(r))};`);
 for(const o of objects.filter(o=>o.kind==='function'))setup.push(`CREATE FUNCTION ${o.name} RETURNS bigint LANGUAGE sql SECURITY INVOKER AS 'SELECT 0::bigint';GRANT EXECUTE ON FUNCTION ${o.name} TO PUBLIC;`);
 for(const o of objects.filter(o=>o.kind==='table'))setup.push(`CREATE TABLE ${o.name}(id bigint);GRANT ${o.preserve_public_privileges.join(',')} ON TABLE ${o.name} TO PUBLIC;`);
 setup.push('CREATE SEQUENCE net.http_request_queue_id_seq;GRANT SELECT,USAGE,UPDATE ON SEQUENCE net.http_request_queue_id_seq TO PUBLIC;RESET ROLE;');
 await sql(setup.join('\n'));
 const profiles=await json(`select jsonb_agg(jsonb_build_object('name',rolname,'login',rolcanlogin,'super',rolsuper,'bypass',rolbypassrls,'inherit',rolinherit) order by rolname) from pg_roles where rolname=ANY(ARRAY[${roleList.map(ql)}])`);
 const expectedProfiles=baseline.roles.map(({name,login,super:s,bypass,inherit})=>({name:mapped(name),login,super:s,bypass,inherit})).sort((a,b)=>a.name.localeCompare(b.name,'en'));
 // Sort JS consistently rather than depending on database collation.
 assert.deepEqual([...profiles].sort((a,b)=>a.name.localeCompare(b.name,'en')),expectedProfiles);
 const edges=await json(`select jsonb_agg(jsonb_build_array(r.rolname,m.rolname,a.admin_option,a.inherit_option,a.set_option)) from pg_auth_members a join pg_roles r on r.oid=a.roleid join pg_roles m on m.oid=a.member where r.rolname=ANY(ARRAY[${roleList.map(ql)}]) and m.rolname=ANY(ARRAY[${roleList.map(ql)}])`);
 assert.deepEqual(edges.map(JSON.stringify).sort(),baseline.memberships.map(m=>JSON.stringify([mapped(m.role),mapped(m.member),m.admin,m.inherit,m.set])).sort());
 record('32 captured role profiles and 22 membership flags represented', {roles:32,memberships:22});
 const before=await json(catalog),beforeMatrix=await json(matrixSql(roleList)),beforeReach=await json(reachSql),beforeAcl=await json(aclSql);
 assert.equal(before.functions.length,12);assert.equal(before.relations.length,3);assert.equal(before.schemas.length,1);
 assert.equal(beforeMatrix.length,2112);
 assert.equal(beforeAcl.filter(r=>r[3]==='PUBLIC').length,32,'Fixture must model all 32 explicit captured PUBLIC ACL entries');
 for(const row of beforeMatrix.filter(r=>!r[3]&&r[2]!=='CREATE'))assert.equal(row[4],true);
 const fingerprint=await sql(`select md5((${catalog})::text)`);
 const guard=`DO $guard$ BEGIN IF md5((${catalog})::text) <> ${ql(fingerprint)} THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='FROZEN_PERMISSION_BASELINE_DRIFT'; END IF; END $guard$;`;
 const grants=objects.map(o=>`GRANT ${o.preserve_public_privileges.join(',')} ON ${objectClause(o)} TO ${roleList.map(qi).join(',')};`).join('\n');
 const revokes=objects.map(o=>`REVOKE ${o.preserve_public_privileges.join(',')} ON ${objectClause(o)} FROM PUBLIC;`).join('\n');
 const prefix=`BEGIN;${guard} SET ROLE ${qi(owner)};`;
 await assert.rejects(sql(prefix+grants+revokes+"DO $x$ BEGIN RAISE EXCEPTION 'INJECTED_AFTER_REVOKE';END $x$;COMMIT;"),failure('P0001','INJECTED_AFTER_REVOKE'));
 assert.deepEqual(await json(catalog),before);assert.deepEqual(await json(matrixSql(roleList)),beforeMatrix);
 record('Injected failure after grants and PUBLIC revokes rolls back all changes');
 // Roster, signature, ACL, body, membership and attribute drift all refuse before grants.
 const driftCases=[
  ['role roster','CREATE ROLE qa_net_unreviewed NOLOGIN;'],
  ['added overload',`SET ROLE ${qi(owner)};CREATE FUNCTION net.http_get(text) RETURNS bigint LANGUAGE sql AS 'SELECT 0::bigint';RESET ROLE;`],
  ['ACL',`SET ROLE ${qi(owner)};GRANT CREATE ON SCHEMA net TO ${qi(mapped('anon'))};RESET ROLE;`],
  ['routine body',`SET ROLE ${qi(owner)};CREATE OR REPLACE FUNCTION net.wake() RETURNS bigint LANGUAGE sql AS 'SELECT 1::bigint';RESET ROLE;`],
  ['membership',`SET ROLE ${qi(owner)};GRANT ${qi(mapped('anon'))} TO ${qi(mapped('dashboard_user'))};RESET ROLE;`],
  ['role attribute',`ALTER ROLE ${qi(mapped('authenticator'))} INHERIT;`],
 ];
 for(const [name,mutation] of driftCases){await assert.rejects(sql('BEGIN;'+mutation+guard+grants+revokes+'COMMIT;'),failure('P0001','FROZEN_PERMISSION_BASELINE_DRIFT'));assert.deepEqual(await json(catalog),before);record('Fail-closed preflight: '+name+' drift');}
 await sql(prefix+grants+revokes+'COMMIT;');
 const after=await json(catalog),afterMatrix=await json(matrixSql(roleList)),afterReach=await json(reachSql),afterAcl=await json(aclSql);
 assert.deepEqual(afterMatrix,beforeMatrix);assert.deepEqual(afterReach,beforeReach);
 assert.deepEqual(after.roles,before.roles);assert.deepEqual(after.memberships,before.memberships);
 const withoutAcl=s=>({...s,schemas:s.schemas.map(r=>r.slice(0,3)),functions:s.functions.map(([oid,sig,ownerId,_acl,body])=>[oid,sig,ownerId,body]),relations:s.relations.map(([oid,name,ownerId,kind,_acl,...flags])=>[oid,name,ownerId,kind,...flags])});
 assert.deepEqual(withoutAcl(after),withoutAcl(before));
 record('32 × 16 object compatibility; all effective rights and grant options unchanged',{object_role_pairs:512,privilege_boolean_comparisons:2112});
 record('All role attributes, 22 membership entries, 1024 MEMBER/USAGE/SET reachability triples, owners, inert bodies and RLS unchanged');
 const publicBefore=beforeAcl.filter(r=>r[3]==='PUBLIC'),publicAfter=afterAcl.filter(r=>r[3]==='PUBLIC');
 assert.equal(publicBefore.length,32);assert.equal(publicAfter.length,0);
 for(const row of beforeAcl.filter(r=>r[3]!=='PUBLIC'))assert(afterAcl.some(x=>JSON.stringify(x)===JSON.stringify(row)));
 const added=afterAcl.filter(row=>!beforeAcl.some(x=>JSON.stringify(x)===JSON.stringify(row)));
 for(const row of added){assert.equal(row[2],owner);assert(roleList.includes(row[3]));assert.equal(row[5],false);const o=objects.find(o=>o.name===row[1]);assert(o);assert(o.preserve_public_privileges.includes(row[4]));}
 assert.equal(beforeAcl.length+added.length-publicBefore.length,afterAcl.length);
 record('Exact ACL delta: only frozen-role preservation grants and 32 PUBLIC removals; no new grant options',{added_preservation_acl_entries:added.length,removed_public_entries:publicBefore.length});
 // Positive actual access: inert non-HTTP helper and empty fictional tables only.
 await sql(roleList.map(r=>`SET ROLE ${qi(r)};SELECT net.check_worker_is_up();SELECT count(*) FROM net.http_request_queue;RESET ROLE;`).join('\n'));
 record('All 32 roles can execute an inert helper and read an empty fictional queue');
 const future=['eddy_handoff_login','eddy_handoff_executor','qa_net_future_unapproved'];
 await sql(future.map((r,i)=>`CREATE ROLE ${qi(r)} ${i===0?'LOGIN':'NOLOGIN'} NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;`).join('\n'));
 const denied=await json(matrixSql(future));assert.equal(denied.length,198);assert(denied.every(r=>r[4]===false));
 const futureReach=await json(`select jsonb_agg(pg_has_role(a,b,'SET')) from unnest(ARRAY[${future.map(ql)}]::text[]) a cross join unnest(ARRAY[${roleList.map(ql)}]::text[]) b`);assert(futureReach.every(v=>v===false));
 record('Both handoff roles and future unapproved role have zero net object/grant-option rights and cannot SET any old role',{privilege_boolean_denials:denied.length,set_role_denials:futureReach.length});
 for(const r of future){
  await assert.rejects(sql(`SET ROLE ${qi(r)};SELECT * FROM net.http_request_queue;`),failure('42501','permission denied for schema net'));
  await assert.rejects(sql(`BEGIN;SET ROLE ${qi(owner)};GRANT USAGE ON SCHEMA net TO ${qi(r)};RESET ROLE;SET ROLE ${qi(r)};SELECT net.check_worker_is_up();COMMIT;`),failure('42501','permission denied for function check_worker_is_up'));
  await assert.rejects(sql(`BEGIN;SET ROLE ${qi(owner)};GRANT USAGE ON SCHEMA net TO ${qi(r)};RESET ROLE;SET ROLE ${qi(r)};SELECT * FROM net.http_request_queue;COMMIT;`),failure('42501','permission denied for table http_request_queue'));
  await assert.rejects(sql(`BEGIN;SET ROLE ${qi(owner)};GRANT USAGE ON SCHEMA net TO ${qi(r)};RESET ROLE;SET ROLE ${qi(r)};SELECT nextval('net.http_request_queue_id_seq');COMMIT;`),failure('42501','permission denied for sequence http_request_queue_id_seq'));
  await assert.rejects(sql(`SET SESSION AUTHORIZATION ${qi(r)};SET ROLE ${qi(mapped('postgres'))};`),failure('42501','permission denied to set role'));
 }
 record('15 actual SQL denials: namespace, function, table, sequence and role switching; lookup permission cannot mask object checks');
 await sql(future.map(r=>`DROP ROLE ${qi(r)};`).join('\n'));
 assert.deepEqual(await json(catalog),after);assert.deepEqual(await json(matrixSql(roleList)),beforeMatrix);
 record('All denied transactions rolled back; original 32-role state remains intact');
 // Exact inverse of the measured delta. Future roles removed first: PUBLIC restore
 // would otherwise regrant them object rights, even when NOLOGIN.
 const inverse=publicBefore.map(row=>`GRANT ${row[4]} ON ${objectClause(objects.find(o=>o.name===row[1]))} TO PUBLIC${row[5]?' WITH GRANT OPTION':''};`).join('\n')+added.map(row=>`REVOKE ${row[4]} ON ${objectClause(objects.find(o=>o.name===row[1]))} FROM ${qi(row[3])};`).join('\n');
 const afterFingerprint=await sql(`select md5((${catalog})::text)`);
 const inverseGuard=`DO $g$ BEGIN IF md5((${catalog})::text) <> ${ql(afterFingerprint)} THEN RAISE EXCEPTION 'ROLLBACK_BASELINE_DRIFT';END IF;END $g$;`;
 await assert.rejects(sql(`BEGIN;CREATE ROLE qa_net_rollback_drift NOLOGIN;${inverseGuard} SET ROLE ${qi(owner)};${inverse}COMMIT;`),failure('P0001','ROLLBACK_BASELINE_DRIFT'));
 assert.deepEqual(await json(catalog),after);
 record('Differential rollback refuses drift without partial restoration');
 await sql(`BEGIN;${inverseGuard} SET ROLE ${qi(owner)};${inverse}COMMIT;`);
 // GRANT/REVOKE may reorder aclitem array entries. Require identical complete
 // grantor/grantee/privilege/grant-option sets, plus every non-ACL catalog field.
 // Keep raw serialization in evidence and strict raw drift guards unchanged.
 const restored=await json(catalog),restoredAcl=await json(aclSql);
 assert.deepEqual(withoutAcl(restored),withoutAcl(before));assert.deepEqual(restoredAcl,beforeAcl);assert.deepEqual(await json(matrixSql(roleList)),beforeMatrix);assert.deepEqual(await json(reachSql),beforeReach);
 result.rollback_catalog={before,restored,identical_acl_entries:true,raw_acl_order_changed:JSON.stringify(restored)!==JSON.stringify(before)};
 assert.equal(await sql('select count(*) from net.http_request_queue'),'0');assert.equal(await sql('select count(*) from net._http_response'),'0');
 record('Exact differential rollback restores original ACLs, direct grants, grant options, memberships, sources and owners; queues empty');
 const defaults=await json("select jsonb_agg(jsonb_build_object('schema',n.nspname,'owner',r.rolname,'acl',n.nspacl::text)) from pg_namespace n join pg_roles r on r.oid=n.nspowner where n.nspname='net'");
 result.schema_baseline=defaults;
 result.matrices={before:beforeMatrix,after:afterMatrix,new_roles:denied,reachability_before:beforeReach,reachability_after:afterReach};
 result.acl_delta={removed_public:publicBefore,added_preservation:added};
 result.fingerprints={before:fingerprint,after:afterFingerprint};
 for(let i=0;i<sourcePaths.length;i++)assert.equal(createHash('sha256').update(await readFile(new URL(sourcePaths[i],root))).digest('hex'),hashes[sourcePaths[i]]);
 await owned.verify();record('Saved review inputs and Vercel guard unchanged; private cluster ownership reverified');
 result.status='PASS';
}catch(e){result.status=result.lifecycle?.failure?.kind==='timeout'?'BLOCKED':'FAIL';result.failure_category=result.status==='BLOCKED'?'local infrastructure timeout':'unresolved test/harness failure';result.failure=owned?owned.cluster.scrub(e.stderr||e.stack||e.message):(e.stack||e.message);console.error(result.failure);process.exitCode=1;}
finally{if(owned){result.cleanup=await owned.close();if(!result.cleanup){result.status='BLOCKED';process.exitCode=1;}}result.finished_at=new Date().toISOString();await writeFile(out,JSON.stringify(result,null,2)+'\n');}
