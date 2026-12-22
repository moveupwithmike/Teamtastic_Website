// Local diagnostic only: never imports provider configuration or contact records.
import assert from 'node:assert/strict';
import dc from 'node:diagnostics_channel';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {openOwnedCluster} from '../qa-owned-postgres/owned-cluster.mjs';
import {ownedDriver} from '../handoff-adapter-prototype/owned-driver.mjs';
const out=process.argv[2];if(!out)throw Error('Unused evidence path required');
try{await readFile(out);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
globalThis.fetch=()=>{throw Error('Provider activity forbidden');};
const result={status:'running',events:[],checks:[],provider_calls:0,started:new Date().toISOString()};
result.source_hashes={};for(const name of ['diagnose-connection.mjs','../handoff-adapter-prototype/owned-driver.mjs'])result.source_hashes[name]=createHash('sha256').update(await readFile(new URL('./'+name,import.meta.url))).digest('hex');
const started=performance.now();let owned;const drivers=[];const subscriptions=[];
const emit=e=>result.events.push({elapsed_ms:Math.round(performance.now()-started),...e});
for(const name of ['postgres:pool','tracing:postgres:connect:start','tracing:postgres:connect:error','tracing:postgres:connect:asyncEnd']) {
 const fn=e=>{if(e.database!==owned?.database)return;emit({channel:name,event:e.event,stats:e.stats,code:e.error?.code,result:e.result?{pid:e.result.pid,status:e.result.status}:undefined});};
 dc.subscribe(name,fn);subscriptions.push([name,fn]);
}
const save=()=>writeFile(out,JSON.stringify(result,null,2)+'\n');
try{
 owned=await openOwnedCluster({container:'supabase_db_teamtastic-r1-qa-p5z9cjbi',onEvidence:e=>{result.lifecycle=e;}});await owned.createDatabase();
 for(const scenario of ['cold_connection','delayed_owned_identity']){
   let calls=0;
   const facade={...owned,async verify(){calls++;if(scenario==='delayed_owned_identity'&&calls===2){emit({scenario,phase:'controlled_ownership_delay_started'});await new Promise(r=>setTimeout(r,6100));}await owned.verify();}};
   const setupStart=performance.now();
   const d=await ownedDriver(facade,{observe:e=>emit({scenario,...e})});drivers.push(d);
   const setupMs=Math.round(performance.now()-setupStart);
   assert.equal(d.pool.options.connect_timeout,5);assert.equal(d.pool.options.queue_timeout,5);assert.equal(d.pool.options.query_timeout,8);
   try{
     const begin=performance.now();
     if(scenario==='cold_connection'){
       const [r]=await d.pool`select current_database() db,session_user usr,pg_backend_pid() pid`;
       assert.equal(r.db,owned.database);assert.equal(r.usr,'eddy_p2a_installer');
       result.checks.push({name:scenario,status:'passed',elapsed_ms:Math.round(performance.now()-begin)});
     }else{
       const [r]=await d.pool`select current_database() db,session_user usr`;
       assert.equal(r.db,owned.database);assert.equal(r.usr,'eddy_p2a_installer');assert.ok(setupMs>=6100);
       const queryMs=Math.round(performance.now()-begin);assert.ok(queryMs<5000);
       result.checks.push({name:'slow ownership setup does not consume unchanged pool deadlines',status:'passed',setup_ms:setupMs,query_ms:queryMs});
     }
   }finally{await d.close();await new Promise(r=>setTimeout(r,1400));}
   await save();
 }
 let release,entered;const gate=new Promise(r=>release=r),barrier=new Promise(r=>entered=r);let checks=0;let delay=false;
 const scenario='close_during_reconnect';const facade={...owned,async verify(){checks++;if(delay){entered();await gate;}await owned.verify();}};
 const d=await ownedDriver(facade,{observe:e=>emit({scenario,...e})});drivers.push(d);await d.pool`select 1`;
 const closedBarrier=new Promise(resolve=>{const off=d.onLoss(()=>{off();resolve();});});
 d.breakConnections();await closedBarrier;delay=true;
 const pending=Promise.resolve(d.pool`select 1`).then(()=>{throw Error('Unexpected query success during delayed reconnect');},e=>e);
 await barrier;await d.close();const closeAt=performance.now()-started;release();const error=await pending;
 assert.ok(error instanceof Error);await new Promise(r=>setTimeout(r,800));
 assert.ok(result.events.some(e=>e.scenario===scenario&&e.phase==='late_socket_refused'));
 assert.ok(!result.events.some(e=>e.scenario===scenario&&e.phase==='docker_pipe_created'&&e.elapsed_ms>closeAt));
 result.checks.push({name:'delayed reconnect cannot create a pipe after close',status:'passed',ownership_checks:checks});
 result.status='passed';
}catch(e){result.status='failed';result.failure={code:e.code,message:owned?owned.cluster.scrub(e.message):e.message};process.exitCode=1;}
finally{
 for(const d of drivers)try{await d.close();}catch{result.driver_cleanup_failure=true;}
 if(owned){result.cleanup=await owned.close();if(!result.cleanup){result.status='blocked';process.exitCode=1;}}
 for(const [name,fn]of subscriptions)dc.unsubscribe(name,fn);
 result.finished=new Date().toISOString();await save();
}
