// Test infrastructure only. Existing utility container, independent data directory/port/passwords.
const {spawn}=require('node:child_process');
const {randomBytes,randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');

class HarnessError extends Error {
 constructor(stage,kind,result={}) {super(`${stage}: ${kind}`);this.stage=stage;this.kind=kind;Object.assign(this,result);}
}
function runBounded(command,args,{input='',timeout=30000,maxBuffer=4*1024*1024,env=process.env,signal}={}) {
 return new Promise((resolve,reject)=>{
  const begin=performance.now();let stdout='',stderr='',settled=false,timedOut=false;
  const child=spawn(command,args,{env,stdio:['pipe','pipe','pipe']});
  const finish=(error,result)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);error?reject(error):resolve(result);};
  const abort=()=>{child.kill('SIGTERM');setTimeout(()=>child.kill('SIGKILL'),500).unref();finish(new HarnessError('subprocess','cancelled',{stdout,stderr}));};
  const timer=setTimeout(()=>{timedOut=true;child.kill('SIGTERM');setTimeout(()=>child.kill('SIGKILL'),500).unref();finish(new HarnessError('subprocess','timeout',{stdout,stderr,timeout_ms:timeout}));},timeout);
  for(const [stream,key] of [[child.stdout,'stdout'],[child.stderr,'stderr']])stream.on('data',chunk=>{
   if(key==='stdout')stdout+=chunk;else stderr+=chunk;
   if(Buffer.byteLength(stdout)+Buffer.byteLength(stderr)>maxBuffer){child.kill('SIGTERM');finish(new HarnessError('subprocess','output_limit'));}
  });
  child.on('error',()=>finish(new HarnessError('subprocess','spawn_failure')));
  child.on('close',(code,exitSignal)=>{const result={stdout,stderr,exit_code:code,signal:exitSignal,milliseconds:Math.round(performance.now()-begin)};if(!timedOut)finish(code===0?null:new HarnessError('subprocess','nonzero_exit',result),result);});
  // Close stdin explicitly, including docker exec -i; never leave an unused pipe attached.
  child.stdin.on('error',()=>{});child.stdin.end(input);
  if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 });
}
const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
class IsolatedPostgres {
 constructor(container,{onEvidence=()=>{},signal}={}) {
  if(!/^supabase_db_teamtastic-r1-qa-[a-z0-9]+$/.test(container||''))throw Error('Explicit Website utility container required');
  this.container=container;this.id=Date.now()+'_'+randomBytes(3).toString('hex');this.root='/tmp/eddy-p2c-infra-'+this.id;this.data=this.root+'/data';this.port=25000+Math.floor(Math.random()*1000);this.name='eddy-p2c-infra-'+this.id;
  this.token=randomUUID();this.adminPassword=randomBytes(24).toString('base64url');this.installerPassword=randomBytes(24).toString('base64url');this.signal=signal;this.onEvidence=onEvidence;
  this.owned=false;this.startAttempted=false;this.started=false;this.evidence={identity:{root:this.root,port:this.port,cluster_name:this.name,token:this.token,container},steps:[],cleanup:{},credentials_saved:false};this.emit();
 }
 scrub(value) {let text=String(value||'');for(const s of [this.adminPassword,this.installerPassword])text=text.split(s).join('[REDACTED_EPHEMERAL_PASSWORD]');return text;}
 emit(){this.onEvidence(this.evidence);}
 async step(stage,fn) {
  const item={stage,status:'running',started_utc:new Date().toISOString()};this.evidence.steps.push(item);this.emit();const start=performance.now();
  try{const result=await fn();item.status='passed';item.milliseconds=Math.round(performance.now()-start);this.emit();return result;}
  catch(error){item.status='failed';item.milliseconds=Math.round(performance.now()-start);item.kind=error.kind||'assertion_or_harness';item.stderr=this.scrub(error.stderr).slice(0,4000);this.evidence.failure={stage,kind:item.kind,stderr:item.stderr};this.emit();throw new HarnessError(stage,item.kind,{stderr:item.stderr});}
 }
 async exec(args,options={}) {return runBounded('docker',['exec','-i','-u','postgres',this.container,...args],{signal:this.signal,...options});}
 async writeOwned(path,text) {
  if(!path.startsWith(this.root+'/'))throw Error('Owned file required');
  return this.exec(['sh','-c','umask 077; cat > "$1"','eddy-owned',path],{input:text});
 }
 async initialize() {
  await this.step('owned_directory',async()=>{
   await this.exec(['sh','-c','umask 077; test ! -e "$1" && mkdir "$1" && printf "%s" "$2" > "$1/OWNER"','eddy-owned',this.root,this.token]);this.owned=true;
  });
  await this.step('initdb_scram',async()=>{
   await this.writeOwned(this.root+'/password',this.adminPassword+'\n');
   await this.exec(['initdb','-D',this.data,'--auth-local=scram-sha-256','--auth-host=scram-sha-256','--username=postgres','--pwfile='+this.root+'/password'],{timeout:45000});
   await this.exec(['rm','--',this.root+'/password']);
  });
  await this.step('private_configuration',async()=>{
   await this.writeOwned(this.data+'/postgresql.auto.conf',`data_directory = '${this.data}'\n`);
   const result=await this.exec(['postgres','-D',this.data,'-C','data_directory']);if(result.stdout.trim()!==this.data)throw Error('Data-directory mismatch');
   await this.exec(['sh','-c','test "$(readlink -f "$1")" = "$1" && test ! -e "$1/postmaster.pid"','eddy-owned',this.data]);
  });
 }
 async start() {
  await this.step('postgres_start',async()=>{this.startAttempted=true;await this.exec(['pg_ctl','-D',this.data,'-l',this.root+'/server.log','-o',`-h 127.0.0.1 -p ${this.port} -k ${this.root} -c cluster_name=${this.name}`,'-t','15','-w','start'],{timeout:20000});this.started=true;});
  await this.step('private_readiness',async()=>{
   const identity=JSON.parse(await this.sql("select json_build_object('name',current_setting('cluster_name'),'directory',current_setting('data_directory'),'version',current_setting('server_version_num'),'encoding',current_setting('server_encoding'));",{admin:true}));
   if(identity.name!==this.name||identity.directory!==this.data||Math.trunc(Number(identity.version)/10000)!==17||identity.encoding!=='UTF8')throw Error('Private PostgreSQL identity/version mismatch');this.evidence.postgres=identity;
  });
 }
 async sql(text,{database='postgres',admin=false,role,password,timeout=30000}={}) {
  if(database!=='postgres'&&!/^eddy_evidence_p2a_[0-9_]+$/.test(database))throw Error('Owned database only');
  const user=role||(admin?'postgres':'eddy_p2a_installer'),credential=password||(admin?this.adminPassword:this.installerPassword);
  const result=await this.exec(['env','PGPASSWORD='+credential,'psql','-h','127.0.0.1','-p',String(this.port),'-U',user,'-d',database,'-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose'],{input:text+'\n',timeout});return result.stdout.trim();
 }
 async bootstrap() {
  await this.step('fixture_principals',()=>this.sql(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create role eddy_p2a_installer login createdb createrole nosuperuser nobypassrls password ${quote(this.installerPassword)};grant anon,authenticated,service_role to eddy_p2a_installer with inherit false,set true;grant pg_read_all_stats,pg_signal_backend to eddy_p2a_installer with inherit true,set false;`,{admin:true}));
 }
 async diagnostic() {
  try{const r=await this.exec(['tail','-n','35',this.root+'/server.log'],{signal:undefined,timeout:10000});this.evidence.server_log=this.scrub(r.stdout);}catch(_error){this.evidence.server_log='Owned startup log unavailable';}this.emit();
 }
 async stopAndRemove() {
  let verifiedStopped=!this.startAttempted;
  if(this.owned) {
   try{
    const owner=await this.exec(['cat',this.root+'/OWNER'],{signal:undefined,timeout:10000});if(owner.stdout!==this.token)throw Error('Owner-token mismatch');
    if(this.startAttempted){
     let status;try{status=await this.exec(['pg_ctl','-D',this.data,'status'],{signal:undefined,timeout:10000});}catch(error){if(error.exit_code===3)verifiedStopped=true;else throw error;}
     if(status){const opts=await this.exec(['cat',this.data+'/postmaster.opts'],{signal:undefined,timeout:10000});if(!opts.stdout.includes(this.data)||!opts.stdout.includes(this.name))throw Error('Postmaster identity mismatch');await this.exec(['pg_ctl','-D',this.data,'-m','fast','-t','15','-w','stop'],{signal:undefined,timeout:20000});verifiedStopped=true;}
    }
    this.evidence.cleanup.graceful_shutdown=verifiedStopped;this.started=false;
    if(!verifiedStopped)throw Error('Cannot verify owned server stopped');
    const processes=await this.exec(['ps','-eo','args='],{signal:undefined,timeout:10000});if(processes.stdout.split('\n').some(line=>line.includes(this.root)))throw Error('Owned postmaster still present');
    this.evidence.cleanup.owned_postmaster_absent=true;
    await this.exec(['rm','-rf','--',this.root],{signal:undefined,timeout:15000});await this.exec(['test','!','-e',this.root],{signal:undefined,timeout:10000});this.owned=false;this.evidence.cleanup.owned_directory_and_sockets_absent=true;
   }catch(error){this.evidence.cleanup.error={kind:error.kind||'ownership_or_cleanup',stderr:this.scrub(error.stderr||error.message)};this.emit();return false;}
  }
  this.emit();return verifiedStopped&&!this.owned;
 }
 contextEnv(){return {EDDY_P2A_OWNED_ROOT:this.root,EDDY_P2A_PORT:String(this.port),EDDY_P2A_CLUSTER_NAME:this.name,EDDY_P2A_INSTALLER_ROLE:'eddy_p2a_installer',EDDY_P2A_INSTALLER_PASSWORD:this.installerPassword};}
}
module.exports={IsolatedPostgres,runBounded,quote,HarnessError};
