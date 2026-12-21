/** Offline only: turn saved, approved catalog evidence into a frozen review artifact. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {render,desiredSnapshot,readOnlyQuery} from './package.mjs';
const [input,destination]=process.argv.slice(2);if(!input||!destination||process.argv.length!==4)throw Error('Saved preflight receipt and NEW output directory required');
const r=JSON.parse(await readFile(input,'utf8'));if(!r.closed||r.operations.length!==4||r.rows>500||r.bytes>262144||r.elapsedMs>180000)throw Error('Incomplete/bounded-out preflight');
const p=r.operations[0].result,s=r.operations[1].result.snapshot;if(p.id!=='cutcpkegxwhnafrvfbcd'||p.status!=='ACTIVE_HEALTHY'||p.database.host!=='db.cutcpkegxwhnafrvfbcd.supabase.co')throw Error('Wrong project receipt');
const {isDeepStrictEqual}=await import('node:util');if(!isDeepStrictEqual(s,r.operations[3].result.snapshot)||r.operations[2].result[0].read_only!=='on')throw Error('Unverified consistency/read-only');
const sql=render(s),dir=resolve(destination);await mkdir(dir,{recursive:false});
await writeFile(resolve(dir,'candidate.sql'),sql);await writeFile(resolve(dir,'post-verify.sql'),readOnlyQuery);await writeFile(resolve(dir,'expected-after.json'),JSON.stringify(desiredSnapshot(s),null,2)+'\n');
await writeFile(resolve(dir,'MANIFEST.json'),JSON.stringify({state:'LOCAL REVIEW PACKAGE; NOT APPLIED; NOT AUTHORIZED FOR APPLICATION',project_id:p.id,target:'public.leads',executor:s.connection.executor,connection_database:s.connection.database,relation_oid:s.target.oid,candidate_sha256:createHash('sha256').update(sql).digest('hex'),input_receipt_sha256:createHash('sha256').update(await readFile(input)).digest('hex'),preflight_ended:r.operations[3].timestamp,one_privilege_delta:'authenticated TRUNCATE removed',manual_apply_method_proposed:'Single reviewed Supabase apply_migration call with exact project_id/query/name after explicit approval; only this SQL and migration-ledger receipt. No directory replay or application deployment.',release_gates:['Owner/platform confirmation of shared dependency safety remains outstanding','Fresh bounded baseline match before any future application','Exact package/target/hash/executor/ledger and verification approval required'],no_automatic_apply:true},null,2)+'\n');
process.stdout.write('Offline candidate prepared; no connection or application performed\n');
