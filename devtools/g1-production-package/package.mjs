/** Offline package renderer. No connection, publishing or application API. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
export const snapshotSQL=(await readFile(new URL('./snapshot.sql',import.meta.url),'utf8')).trim();
const clone=x=>JSON.parse(JSON.stringify(x));
export function validateBaseline(s){
 assert.ok(s&&s.target&&s.connection&&s.executor_owner_usage===true,'Owner authority unavailable');
 assert.equal(s.target.schema,'public');assert.equal(s.target.table,'leads');assert.equal(s.target.kind,'r');assert.equal(s.target.rls,true);assert.equal(s.inheritance.length,0);
 assert.equal(s.target.owner,s.connection.executor,'Exact owner executor required');assert.equal(s.connection.executor,s.connection.session_user,'No switched executor');assert.match(s.connection.server_version_num,/^17[0-9]{4}$/);
 const auth=s.roles.find(r=>r.name==='authenticated');assert.ok(auth&&!auth.login&&!auth.superuser&&!auth.bypass_rls,'Unexpected authenticated authority');
 const entries=s.acl.filter(x=>x.grantee==='authenticated'&&x.privilege==='TRUNCATE');assert.equal(entries.length,1,'Exactly one direct grant required');assert.equal(entries[0].grantor,s.target.owner);assert.equal(entries[0].grantable,false,'Delegated grant option outside scope');
 for(const [role,value]of [['authenticated',true],['anon',false],['service_role',true]])assert.equal(s.permissions.find(x=>x.role===role&&x.privilege==='TRUNCATE')?.effective,value,'Missing or unexpected effective baseline');
 assert.equal(s.acl.some(x=>x.grantee==='PUBLIC'&&x.privilege==='TRUNCATE'),false,'PUBLIC path outside scope');
 for(const key of ['acl','roles','memberships','columns','constraints','indexes','policies','triggers','inheritance','permissions'])assert.ok(Array.isArray(s[key]),'Missing metadata array');
}
export function desiredSnapshot(s){validateBaseline(s);const out=clone(s);out.acl=out.acl.filter(x=>!(x.grantee==='authenticated'&&x.privilege==='TRUNCATE'));out.permissions=out.permissions.map(x=>x.role==='authenticated'&&x.privilege==='TRUNCATE'?{...x,effective:false}:x);return out;}
const literal=s=>"'"+JSON.stringify(s).replaceAll("'","''")+"'::jsonb";
export function render(s){
 const desired=desiredSnapshot(s);
 const text=JSON.stringify([s,desired]);let tag='$g1$',index=0;while(text.includes(tag))tag='$g1_'+(++index)+'$';
 return `-- REVIEW ARTIFACT ONLY. No hosted application authorized. Exact project is bound by the separate manifest.\nBEGIN;\nSET LOCAL statement_timeout='10s';\nSET LOCAL lock_timeout='1s';\nSET LOCAL search_path=pg_catalog;\nDO ${tag}\nDECLARE\n expected jsonb := ${literal(s)};\n desired jsonb := ${literal(desired)};\n payload jsonb;\nBEGIN\n IF current_setting('transaction_read_only') <> 'off' THEN RAISE EXCEPTION 'G1 writable executor required'; END IF;\n SELECT g1_metadata INTO payload FROM (${snapshotSQL}) q;\n IF payload->>'within_bounds' IS DISTINCT FROM 'true' OR payload->'snapshot' IS DISTINCT FROM expected THEN\n  RAISE EXCEPTION 'G1 precondition drift, wrong target/executor, missing or bounded-out metadata';\n END IF;\n REVOKE TRUNCATE ON TABLE public.leads FROM authenticated;\n SELECT g1_metadata INTO payload FROM (${snapshotSQL}) q;\n IF payload->>'within_bounds' IS DISTINCT FROM 'true' OR payload->'snapshot' IS DISTINCT FROM desired THEN\n  RAISE EXCEPTION 'G1 postcondition failed; effective privilege or unrelated metadata changed; rollback required';\n END IF;\nEND ${tag};\nCOMMIT;\n`;
}
export const readOnlyQuery=`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout='10s'; SET LOCAL lock_timeout='1s'; SET LOCAL search_path=pg_catalog; ${snapshotSQL}; COMMIT;\n`;
export function verifyReadOnlyReceipt(envelope,expected){assert.equal(envelope.within_bounds,true);assert.ok(envelope.metadata_rows<=400&&envelope.snapshot_bytes<=180000);assert.deepEqual(envelope.snapshot,expected);return true;}
