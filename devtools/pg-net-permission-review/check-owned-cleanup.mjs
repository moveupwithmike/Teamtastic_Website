// Bounded recovery of exactly the owned failed fixture, never a shared database.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile} from 'node:fs/promises';
import {safeEnv,localDockerEndpoint} from '../qa-owned-postgres/owned-cluster.mjs';
const exec=promisify(execFile),[input,output]=process.argv.slice(2);
// Filter only server/initializer processes, not this cleanup shell/awk command.
const processGuard='$2 ~ /^(initdb|postgres|pg_ctl)$/ && index($0,root) {found=1} END {exit found ? 1 : 0}';
if(input==='--self-test'){
 const fixtureRoot='/tmp/eddy-p2c-infra-123_abcdef';
 const run=lines=>new Promise((resolve,reject)=>{const child=execFile('awk',['-v','root='+fixtureRoot,processGuard],(error)=>{if(error&&error.code!==1)reject(error);else resolve(error?.code||0);});child.stdin.end(lines);});
 assert.equal(await run('10 sh sh -c cleanup '+fixtureRoot+'\n11 awk awk -v root='+fixtureRoot+'\n12 postgres postgres -D /unrelated\n'),0);
 assert.equal(await run('13 initdb initdb -D '+fixtureRoot+'/data\n'),1);
 assert.equal(await run('14 postgres postgres -D '+fixtureRoot+'/data\n'),1);
 console.log('PASS: cleanup guard ignores its own shell/awk, refuses owned initdb and postgres');
 process.exit(0);
}
try{await readFile(output);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
const run=JSON.parse(await readFile(input,'utf8')),identity=run.lifecycle?.identity;
if(!identity||!/^\/tmp\/eddy-p2c-infra-[0-9]+_[a-f0-9]{6}$/.test(identity.root)||!/^supabase_db_teamtastic-r1-qa-[a-z0-9]+$/.test(identity.container)||!/^[a-f0-9-]{36}$/.test(identity.token))throw Error('Owned fixture identity required');
if(run.lifecycle.steps.some(s=>s.stage==='postgres_start'))throw Error('Startup attempted: separate shutdown review required');
const evidence={status:'BLOCKED',identity,checks:[],started_at:new Date().toISOString(),test_retry:false};
try{
 const endpoint=JSON.parse((await exec('docker',['context','inspect','desktop-linux','--format','{{json .Endpoints.docker.Host}}'],{env:safeEnv(),timeout:10000,maxBuffer:65536})).stdout);
 localDockerEndpoint(endpoint);evidence.checks.push('Local Unix Docker endpoint verified');
 const script=`set -eu
fixture_root="$1"
fixture_token="$2"
if test ! -e "$fixture_root"; then printf '%s\\n' 'OWNED_ROOT_ALREADY_ABSENT'; exit 0; fi
test "$(cat "$fixture_root/OWNER")" = "$fixture_token"
printf '%s\\n' 'OWNER_VERIFIED'
test ! -e "$fixture_root/data/postmaster.pid"
ps -eo pid=,comm=,args= | awk -v root="$fixture_root" '${processGuard}'
rm -rf -- "$fixture_root"
test ! -e "$fixture_root"
printf '%s\\n' 'OWNED_ROOT_REMOVED_AND_ABSENT'
`;
 const r=await exec('docker',['--context','desktop-linux','exec','-i','-u','postgres',identity.container,'sh','-c',script,'eddy-owned-cleanup',identity.root,identity.token],{env:safeEnv(),timeout:15000,maxBuffer:65536});
 evidence.stdout=r.stdout.trim();if(!['OWNED_ROOT_ALREADY_ABSENT','OWNED_ROOT_REMOVED_AND_ABSENT'].includes(evidence.stdout.split('\n').at(-1)))throw Error('No positive cleanup result');
 evidence.status='PASS';evidence.checks.push('Exact root absent; no shared resource touched');
}catch(e){evidence.partial_stdout=String(e.stdout||'').trim();evidence.failure={code:e.code??null,killed:e.killed??false,message:e.killed?'Bounded Docker operation timed out':String(e.stderr||e.message).slice(0,2000)};process.exitCode=1;}
evidence.finished_at=new Date().toISOString();await writeFile(output,JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify({status:evidence.status,checks:evidence.checks,failure:evidence.failure}));
