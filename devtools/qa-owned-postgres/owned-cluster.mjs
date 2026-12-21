import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile),here=dirname(fileURLToPath(import.meta.url));
export const safeEnv=()=>({...Object.fromEntries(Object.entries(process.env).filter(([k])=>['PATH','HOME','TMPDIR','LANG','LC_ALL','SHELL','USER','LOGNAME'].includes(k))),NODE_ENV:/** @type {'test'} */('test')});
const hash=b=>createHash('sha256').update(b).digest('hex');
export async function loadFixtureHelper(){
 const helper=await readFile(resolve(here,'../../docs/tracking/evidence/g1-bounce-git-main-sync/fixture-source/isolated-postgres.cjs'));
 if(hash(helper)!=='f3132907b730502062c58608fdd6b28882a6aaa48b017d177c9c499f84938818')throw Error('Pinned fixture-helper integrity mismatch');
 return {files:new Map([['scripts/qa/lib/isolated-postgres.cjs',helper.toString()]])};
}
export function localDockerEndpoint(value){if(typeof value!=='string'||!/^unix:\/\/\/[^\r\n\0?#]+$/.test(value))throw Error('Local Unix Docker endpoint required');return value;}
export async function openOwnedCluster({container,onEvidence=()=>{}}){
 if(process.env.NODE_ENV==='production'||!/^supabase_db_teamtastic-r1-qa-[a-z0-9]+$/.test(container||''))throw Error('Explicit owned Website QA container required');
 const context='desktop-linux';
 const endpoint=async()=>localDockerEndpoint(JSON.parse((await exec('docker',['context','inspect',context,'--format','{{json .Endpoints.docker.Host}}'],{env:safeEnv(),timeout:10000,maxBuffer:65536})).stdout));
 const pinnedEndpoint=await endpoint();
 const history=await loadFixtureHelper(),temp=await mkdtemp(resolve(tmpdir(),'eddy-i2-helper-'));
 const helper='scripts/qa/lib/isolated-postgres.cjs';await writeFile(resolve(temp,'isolated-postgres.cjs'),history.files.get(helper),{mode:0o600});
 const {IsolatedPostgres}=createRequire(import.meta.url)(resolve(temp,'isolated-postgres.cjs'));
 const cluster=new IsolatedPostgres(container,{onEvidence});
 // The accepted helper is unchanged; its process launcher inherits only this allowlisted environment.
 const originalExec=cluster.exec.bind(cluster);cluster.exec=async(args,options={})=>{if(await endpoint()!==pinnedEndpoint)throw Error('Docker endpoint changed');return originalExec(args,{...options,env:{...safeEnv(),DOCKER_CONTEXT:context}});};
 let closed=false;
 try{await cluster.initialize();await cluster.start();await cluster.bootstrap();}catch(error){await cluster.stopAndRemove();await rm(temp,{recursive:true,force:true});throw error;}
 const database='eddy_evidence_p2a_'+Date.now()+'_'+Math.floor(Math.random()*1000000);
 const installer=text=>cluster.sql(text,{database});
 const cleanError=()=>Error('Owned isolated PostgreSQL operation failed; no candidate generated');
 return {history,database,cluster,installer,cleanError,
  async verify(){if(closed||!cluster.started||!cluster.owned)throw Error('Owned cluster unavailable');const owner=await cluster.exec(['cat',cluster.root+'/OWNER']);if(owner.stdout!==cluster.token)throw Error('Owner token mismatch');const value=JSON.parse(await cluster.sql("select json_build_object('cluster',current_setting('cluster_name'),'directory',current_setting('data_directory'))",{admin:true}));if(value.cluster!==cluster.name||value.directory!==cluster.data)throw Error('Owned identity mismatch');},
  async createDatabase(){await cluster.sql('create database '+database);},
  async close(){if(closed)return true;const ok=await cluster.stopAndRemove();if(ok){closed=true;await rm(temp,{recursive:true,force:true});}return ok;},
 };
}
