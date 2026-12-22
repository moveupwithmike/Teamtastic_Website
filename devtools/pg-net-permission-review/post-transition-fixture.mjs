// Owned local ACL model only; no extension, HTTP, credentials or hosted endpoint.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const qi=s=>'"'+s.replaceAll('"','""')+'"',ql=s=>"'"+s.replaceAll("'","''")+"'";
export async function preparePostTransitionNet(owned){
 await owned.verify();assert.match(owned.database,/^eddy_evidence_p2a_[0-9]+_[0-9]+$/);
 const baseBytes=await readFile(new URL('../../docs/tracking/evidence/pg-net-dependency-review/BASELINE.json',import.meta.url));
 const planBytes=await readFile(new URL('../../docs/tracking/evidence/pg-net-dependency-review/PROPOSED_PERMISSION_TRANSITION.json',import.meta.url));
 const base=JSON.parse(baseBytes),plan=JSON.parse(planBytes);assert.equal(base.roles.length,32);assert.equal(plan.objects.length,16);assert.deepEqual(base.roles.map(r=>r.name),plan.existing_principals_to_preserve);
 // Existing helper browser/service roles must be the very roles used by broker
 // regression, rather than aliases. Bootstrap postgres remains untouched.
 const map=n=>n.startsWith('pg_')||['anon','authenticated','service_role'].includes(n)?n:'qa_net_'+n;
 const names=base.roles.map(r=>map(r.name)),owner=map('supabase_admin');
 const sql=s=>owned.cluster.sql(s,{database:owned.database,admin:true});
 const json=async s=>JSON.parse(await sql(s));
 const clause=o=>o.kind==='schema'?'SCHEMA net':`${o.kind.toUpperCase()} ${o.name}`;
 const setup=[];
 for(const r of base.roles.filter(r=>map(r.name)!==r.name))setup.push(`CREATE ROLE ${qi(map(r.name))} ${r.login?'LOGIN':'NOLOGIN'} ${r.super?'SUPERUSER':'NOSUPERUSER'} ${r.bypass?'BYPASSRLS':'NOBYPASSRLS'} ${r.inherit?'INHERIT':'NOINHERIT'};`);
 setup.push(`SET ROLE ${qi(owner)};`);
 for(const m of base.memberships.filter(m=>!m.member.startsWith('pg_')))setup.push(`GRANT ${qi(map(m.role))} TO ${qi(map(m.member))} WITH ADMIN ${m.admin}, INHERIT ${m.inherit}, SET ${m.set};`);
 setup.push('CREATE SCHEMA net;GRANT USAGE ON SCHEMA net TO PUBLIC;');
 for(const r of ['supabase_functions_admin','postgres','anon','authenticated','service_role'])setup.push(`GRANT USAGE ON SCHEMA net TO ${qi(map(r))};`);
 for(const o of plan.objects.filter(o=>o.kind==='function'))setup.push(`CREATE FUNCTION ${o.name} RETURNS bigint LANGUAGE sql SECURITY INVOKER AS 'SELECT 0::bigint';GRANT EXECUTE ON FUNCTION ${o.name} TO PUBLIC;`);
 for(const o of plan.objects.filter(o=>o.kind==='table'))setup.push(`CREATE TABLE ${o.name}(id bigint);GRANT ${o.preserve_public_privileges.join(',')} ON TABLE ${o.name} TO PUBLIC;`);
 setup.push('CREATE SEQUENCE net.http_request_queue_id_seq;GRANT SELECT,USAGE,UPDATE ON SEQUENCE net.http_request_queue_id_seq TO PUBLIC;RESET ROLE;');
 await sql(setup.join('\n'));
 const profiles=await json(`SELECT jsonb_agg(jsonb_build_object('name',rolname,'login',rolcanlogin,'super',rolsuper,'bypass',rolbypassrls,'inherit',rolinherit)) FROM pg_roles WHERE rolname=ANY(ARRAY[${names.map(ql)}])`);
 const sort=a=>a.sort((a,b)=>a.name.localeCompare(b.name,'en'));
 assert.deepEqual(sort(profiles),sort(base.roles.map(({name,login,super:s,bypass,inherit})=>({name:map(name),login,super:s,bypass,inherit}))));
 const matrix=roles=>`SELECT jsonb_agg(x ORDER BY x) FROM (${roles.flatMap(r=>plan.objects.flatMap(o=>(o.kind==='schema'?['USAGE','CREATE']:o.preserve_public_privileges).flatMap(p=>[false,true].map(g=>{
 const fn={schema:'has_schema_privilege',function:'has_function_privilege',table:'has_table_privilege',sequence:'has_sequence_privilege'}[o.kind];return `SELECT jsonb_build_array(${ql(r)},${ql(o.name)},${ql(p)},${g},${fn}(${ql(r)},${ql(o.name)},${ql(p+(g?' WITH GRANT OPTION':''))})) x`;
 })))).join(' UNION ALL ')}) q`;
 const snapshot=`SELECT jsonb_build_object('schema',(select jsonb_agg(jsonb_build_array(oid,nspowner,nspacl::text)) from pg_namespace where nspname='net'),'functions',(select jsonb_agg(jsonb_build_array(p.oid,p.proowner,p.proacl::text,md5(pg_get_functiondef(p.oid))) order by p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='net'),'relations',(select jsonb_agg(jsonb_build_array(c.oid,c.relowner,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity) order by c.oid) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='net'))`;
 const before=await json(matrix(names));assert.equal(before.length,2112);
 const fingerprint=await sql(`select md5((${snapshot})::text)`);
 await sql(`BEGIN;DO $g$ BEGIN IF md5((${snapshot})::text)<>${ql(fingerprint)} THEN RAISE EXCEPTION 'LOCAL_NET_DRIFT';END IF;END $g$;SET ROLE ${qi(owner)};`+plan.objects.map(o=>`GRANT ${o.preserve_public_privileges.join(',')} ON ${clause(o)} TO ${names.map(qi).join(',')};REVOKE ${o.preserve_public_privileges.join(',')} ON ${clause(o)} FROM PUBLIC;`).join('\n')+'COMMIT;');
 assert.deepEqual(await json(matrix(names)),before);const after=await json(snapshot);
 const evidence={mode:'inert post-transition permission model; not pg_net runtime',source_hashes:{baseline:createHash('sha256').update(baseBytes).digest('hex'),plan:createHash('sha256').update(planBytes).digest('hex')},role_mapping:base.roles.map(r=>[r.name,map(r.name)]),existing_role_permission_comparisons:2112,existing_rights_preserved:true,limitations:['anon/authenticated/service_role use actual helper roles; other non-predefined roles use fictional aliases','Helper database owner/bootstrap retained; this is not a hosted role/ownership clone','No extension, hooks, jobs, HTTP or providers; managed lifecycle still unverified'],before_matrix:before,post_transition_catalog:after};
 return {evidence,async verify(restrictedRoles=[]){
  assert.deepEqual(await json(snapshot),after);assert.deepEqual(await json(matrix(names)),before);
  if(restrictedRoles.length){
   const denied=await json(matrix(restrictedRoles));assert(denied.every(r=>r[4]===false));evidence.restricted_permission_denials=denied.length;
   const setRights=await json(`select jsonb_agg(pg_has_role(a,b,'SET')) from unnest(ARRAY[${restrictedRoles.map(ql)}]::text[]) a cross join unnest(ARRAY[${names.map(ql)}]::text[]) b`);assert(setRights.every(v=>v===false));evidence.restricted_set_role_denials=setRights.length;
   for(const r of restrictedRoles){
    for(const query of ['SELECT net.check_worker_is_up()','SELECT * FROM net.http_request_queue',"SELECT nextval('net.http_request_queue_id_seq')"]){
     await assert.rejects(sql(`BEGIN;SET ROLE ${qi(owner)};GRANT USAGE ON SCHEMA net TO ${qi(r)};RESET ROLE;SET ROLE ${qi(r)};${query};COMMIT;`),e=>e.exit_code===3&&/42501/.test(e.stderr));
    }
   }
   evidence.actual_object_denials=restrictedRoles.length*3;
  }
  assert.deepEqual(await json(snapshot),after);assert.equal(await sql('select count(*) from net.http_request_queue'),'0');assert.equal(await sql('select count(*) from net._http_response'),'0');await owned.verify();evidence.final_state_unchanged=true;evidence.queues_empty=true;
 }};
}
