import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { openOwnedCluster } from '../qa-owned-postgres/owned-cluster.mjs';
import { startupStep } from './startup-diagnostics.mjs';
const out = process.argv[2];
if(!out)throw Error('New evidence path required');
try{await readFile(out);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
globalThis.fetch=()=>{throw Error('Provider/network operation forbidden');};
const result={status:'running',checks:[],clusters:[],provider_calls:0};
const save=()=>writeFile(out,JSON.stringify(result,null,2)+'\n');
let owned;
async function expectedFailure(phase,fn,sqlstate,exit) {
  const record={};let original;
  await assert.rejects(startupStep(record,phase,async()=>{try{return await fn();}catch(e){original=e;throw e;}},{sanitize:t=>owned.cluster.scrub(t)}), e=>e===original);
  const item=record.startup_steps[0];assert.equal(item.status,'failed');assert.equal(record.failed_startup_phase,phase);
  if(sqlstate)assert.equal(item.error.sqlstate,sqlstate,JSON.stringify(item));
  if(exit!==undefined)assert.equal(item.error.exit_code,exit);
  assert.ok(item.error.stderr||item.error.message);
  result.checks.push({name:phase,status:'passed',captured:item});await save();
}
try {
  for(let cycle=0;cycle<2;cycle++) {
    const record={};
    owned=await startupStep(record,'open_owned_cluster',()=>openOwnedCluster({container:'supabase_db_teamtastic-r1-qa-p5z9cjbi',onEvidence:e=>{record.lifecycle=e;}}));
    try {
      const options={sanitize:t=>owned.cluster.scrub(t)};
      await startupStep(record,'create_owned_database',()=>owned.createDatabase(),options);
      await startupStep(record,'verify_owned_identity',()=>owned.verify(),options);
      result.checks.push({name:'fresh private setup cycle '+cycle,status:'passed',steps:record.startup_steps});
      if(cycle===0) {
        await expectedFailure('duplicate_database',()=>owned.createDatabase(),'42P04',3);
        await owned.cluster.sql('alter role eddy_p2a_installer nocreatedb',{admin:true});
        try {await expectedFailure('database_creation_permission',()=>owned.createDatabase(),'42501',3);}
        finally {await owned.cluster.sql('alter role eddy_p2a_installer createdb',{admin:true});}
        await expectedFailure('authentication_failure',()=>owned.cluster.sql('select 1',{password:'fictional-wrong-password'}),null,2);
        await expectedFailure('docker_exec_nonzero',()=>owned.cluster.exec(['sh','-c','exit 17']),null,17);
        const token=owned.cluster.token;owned.cluster.token='fictional-mismatched-owner';
        try{await expectedFailure('ownership_verification',()=>owned.verify());}finally{owned.cluster.token=token;}
        await owned.cluster.exec(['pg_ctl','-D',owned.cluster.data,'-m','fast','-w','stop']);owned.cluster.started=false;
        try {await expectedFailure('private_server_unavailable',()=>owned.cluster.sql('select 1'),null,2);}
        finally {await owned.cluster.start();}
        await owned.verify();
        result.checks.push({name:'ownership/server recovery restores exact private identity',status:'passed'});
      }
    } finally {
      const cleanup=await owned.close();record.cleanup=cleanup;result.clusters.push(record);
      assert.ok(cleanup,'Owned fixture cleanup must succeed');owned=null;await save();
    }
  }
  const sentinel='EPHEMERAL-'+randomUUID();const record={};const original=Object.assign(Error('fault '+sentinel),{stderr:'FATAL: 28P01: '+sentinel+' postgresql://test:'+sentinel+'@localhost/test',exit_code:2});
  await assert.rejects(startupStep(record,'redaction_check',()=>Promise.reject(original),{sanitize:t=>t.replaceAll(sentinel,'[REDACTED]')}),e=>e===original);
  assert.ok(!JSON.stringify(record).includes(sentinel));assert.ok(!JSON.stringify(record).includes('test:'+sentinel));
  result.checks.push({name:'credential redaction preserves original thrown error without exposing secrets',status:'passed'});
  assert.equal(result.checks.length,10);result.status='passed';
} catch(e) {result.status='failed';result.failure=owned?owned.cluster.scrub(e.stderr||e.message):e.message;process.exitCode=1;}
finally {if(owned)result.final_cleanup=await owned.close();await save();}
