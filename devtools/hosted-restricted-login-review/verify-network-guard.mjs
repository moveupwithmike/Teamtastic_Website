// Metadata-only permission proof against fictional stand-ins, not pg_net itself.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {openOwnedCluster} from '../qa-owned-postgres/owned-cluster.mjs';
const out=process.argv[2];if(!out)throw Error('Unused evidence path required');
try{await readFile(out);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
globalThis.fetch=()=>{throw Error('Provider activity forbidden');};
const result={status:'running',checks:[],provider_calls:0,extension_stub_only:true};let owned;
const guard=await readFile(new URL('./public-network-guard.sql',import.meta.url),'utf8');
result.guard_sha256=createHash('sha256').update(guard).digest('hex');
try{
 owned=await openOwnedCluster({container:'supabase_db_teamtastic-r1-qa-p5z9cjbi',onEvidence:e=>result.lifecycle=e});await owned.createDatabase();
 await owned.installer(`create schema net;grant usage on schema net to public;
 create role eddy_public_probe nologin noinherit nosuperuser nobypassrls;
 create table net.http_request_queue(id bigint);grant all on net.http_request_queue to public;
 create function net.http_post(text) returns bigint language sql security invoker as 'select 0::bigint';`);
 const r=JSON.parse(await owned.installer("select json_build_object('schema_usage',has_schema_privilege('eddy_public_probe','net','USAGE'),'queue_insert',has_table_privilege('eddy_public_probe','net.http_request_queue','INSERT'),'http_execute',has_function_privilege('eddy_public_probe','net.http_post(text)','EXECUTE'))"));
 assert.deepEqual(r,{schema_usage:true,queue_insert:true,http_execute:true});
 result.checks.push({name:'NOINHERIT does not remove PUBLIC schema/table/function rights',status:'passed',metadata:r});
 await assert.rejects(owned.installer('BEGIN;'+guard+'CREATE ROLE eddy_handoff_login NOLOGIN;COMMIT;'),e=>e.exit_code===3&&/42501/.test(e.stderr)&&/BLOCKED_PUBLIC_NETWORK_AUTHORITY/.test(e.stderr));
 assert.equal(await owned.installer("select count(*) from pg_roles where rolname='eddy_handoff_login'"),'0');
 result.checks.push({name:'exact guard refuses inherited network authority before any handoff role creation',status:'passed'});
 // Local stand-in only: no extension or hosted PUBLIC privileges are changed.
 await owned.installer('revoke usage on schema net from public');
 await owned.installer('BEGIN;'+guard+'ROLLBACK;');
 result.checks.push({name:'guard accepts a stand-in namespace without inherited PUBLIC reachability',status:'passed'});
 assert.equal(await owned.installer('select count(*) from net.http_request_queue'),'0');
 result.checks.push({name:'no HTTP function or request queue row used; fixture queue remains empty',status:'passed'});
 result.status='passed';
}catch(e){result.status='failed';result.failure=owned?owned.cluster.scrub(e.stderr||e.message):e.message;process.exitCode=1;}
finally{if(owned){result.cleanup=await owned.close();if(!result.cleanup){result.status='blocked';process.exitCode=1;}}await writeFile(out,JSON.stringify(result,null,2)+'\n');}
