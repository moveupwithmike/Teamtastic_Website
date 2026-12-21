/** Local framework -> real Supabase SDK -> real PostgREST -> owned PG17 only. */
import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,mkdtemp,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import http from 'node:http';
import net from 'node:net';
import {Webhook} from 'svix';
import {openOwnedCluster,safeEnv} from '../qa-owned-postgres/owned-cluster.mjs';
const exec=promisify(execFile),[mode,output]=process.argv.slice(2);if(mode!=='--fictional'||!output)throw Error('Explicit fictional mode/new evidence path required');
try{await readFile(output);throw Error('Existing evidence refused');}catch(e){if(e.code!=='ENOENT')throw e;}
const root=resolve('.'),token=randomUUID(),suffix=randomBytes(5).toString('hex'),utility='supabase_db_teamtastic-r1-qa-route'+suffix,restName='eddy-route-rest-'+suffix;
const result={status:'running',checks:[],scope:'Unmodified route/helper in minimal local Next app; real SDK/PostgREST14.1 and private PG17, no production clone/provider',owner:token};
let owned,dir,next,proxy,utilityId,restId;const secrets=[],children=[];let serverLog='';
const scrub=e=>{let s=String(e.stderr||e.stack||e.message||e);for(const v of secrets)s=s.split(v).join('[REDACTED_QA_SECRET]');return owned?owned.cluster.scrub(s):s;};
const docker=async args=>(await exec('docker',['--context','desktop-linux',...args],{env:safeEnv(),timeout:20000,maxBuffer:1024*1024})).stdout.trim();
const save=()=>writeFile(output,JSON.stringify(result,null,2)+'\n');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn,label)=>{for(let i=0;i<60;i++){try{const x=await fn();if(x)return x;}catch{}await pause(250);}throw Error(label+' not ready within15seconds');};
const check=async(name,fn)=>{await owned.verify();try{await fn();result.checks.push({name,status:'passed'});process.stdout.write('PASS '+name+'\n');}catch(e){result.checks.push({name,status:'failed',error:scrub(e)});throw e;}finally{await save();}};
const freePort=()=>new Promise((done,fail)=>{const s=net.createServer();s.once('error',fail);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>done(p));});});
try{
 const imagePG=await docker(['inspect','supabase_db_teamtastic-r1-qa-p5z9cjbi','--format','{{.Image}}']),imageREST=await docker(['inspect','supabase_rest_teamtastic-r1-qa-p5z9cjbi','--format','{{.Image}}']);
 assert.match(imagePG,/^sha256:[a-f0-9]{64}$/);assert.match(imageREST,/^sha256:[a-f0-9]{64}$/);result.images={postgres:imagePG,postgrest:imageREST,pull:'never'};
 dir=await mkdtemp(resolve(tmpdir(),'eddy-route-rest-'));utilityId=await docker(['run','-d','--pull=never','--name',utility,'--label','eddy.qa.owner='+token,'-p','127.0.0.1::3000','--entrypoint','/bin/sh',imagePG,'-c','exec sleep 600']);
 owned=await openOwnedCluster({container:utility,onEvidence:e=>result.lifecycle=e});await owned.createDatabase();await owned.installer(await readFile(new URL('./fixture.sql',import.meta.url),'utf8'));
 const authPassword=randomBytes(24).toString('hex'),jwtSecret=randomBytes(32).toString('hex');secrets.push(authPassword,jwtSecret);
 await owned.cluster.sql("create role qa_rest_authenticator login noinherit password '"+authPassword+"';grant service_role to qa_rest_authenticator with inherit false,set true;",{admin:true});
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),unsigned=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iss:'owned-qa',exp:Math.floor(Date.now()/1000)+600});
 const jwt=unsigned+'.'+createHmac('sha256',jwtSecret).update(unsigned).digest('base64url');secrets.push(jwt);
 const envFile=resolve(dir,'rest.env');await writeFile(envFile,['PGRST_DB_URI=postgresql://qa_rest_authenticator:'+authPassword+'@127.0.0.1:'+owned.cluster.port+'/'+owned.database,'PGRST_DB_SCHEMAS=public','PGRST_DB_ANON_ROLE=anon','PGRST_JWT_SECRET='+jwtSecret,'PGRST_SERVER_PORT=3000','PGRST_SERVER_HOST=0.0.0.0','PGRST_LOG_LEVEL=error'].join('\n')+'\n',{mode:0o600});
 restId=await docker(['run','-d','--pull=never','--name',restName,'--label','eddy.qa.owner='+token,'--network','container:'+utility,'--env-file',envFile,imageREST]);
 const mappings=JSON.parse(await docker(['inspect',utilityId,'--format','{{json .NetworkSettings.Ports}}'])),restPort=mappings['3000/tcp'][0].HostPort,restBase='http://127.0.0.1:'+restPort;
 await wait(async()=>{const r=await fetch(restBase+'/resend_webhook_events?select=svix_id',{headers:{Authorization:'Bearer '+jwt},signal:AbortSignal.timeout(1000)});return r.ok;},'PostgREST');
 // Transparent local prefix gateway only; no query/body/result mocking.
 proxy=http.createServer(async(req,res)=>{try{if(!req.url.startsWith('/rest/v1/')){res.writeHead(404);res.end();return;}const chunks=[];for await(const chunk of req)chunks.push(chunk);const headers={...req.headers};delete headers.host;delete headers['content-length'];const r=await fetch(restBase+req.url.slice('/rest/v1'.length),{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks),signal:AbortSignal.timeout(5000)});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}catch{res.writeHead(502);res.end('Owned gateway error');}});
 await new Promise(r=>proxy.listen(0,'127.0.0.1',r));const sdkURL='http://127.0.0.1:'+proxy.address().port;
 const app=resolve(dir,'app');await mkdir(resolve(app,'src/app/api/resend/webhook'),{recursive:true});await mkdir(resolve(app,'src/lib/server'),{recursive:true});
 const copies=['src/app/api/resend/webhook/route.js','src/lib/server/supabase-admin.js'];result.exact_source_hashes={};for(const p of copies){const bytes=await readFile(resolve(root,p));await writeFile(resolve(app,p),bytes);result.exact_source_hashes[p]=createHash('sha256').update(bytes).digest('hex');}
 await writeFile(resolve(app,'package.json'),JSON.stringify({private:true,type:'module'}));await writeFile(resolve(app,'jsconfig.json'),JSON.stringify({compilerOptions:{baseUrl:'.',paths:{'@/*':['./src/*']}}}));
 await writeFile(resolve(app,'src/app/layout.jsx'),'export default function Layout({children}){return <html><body>{children}</body></html>}');await writeFile(resolve(app,'src/app/page.jsx'),'export default function Page(){return <p>Owned QA only</p>}');
 await writeFile(resolve(app,'next.config.mjs'),'export default {allowedDevOrigins:["127.0.0.1"]};');await symlink(resolve(root,'node_modules'),resolve(app,'node_modules'),'dir');
 const hookSecret='whsec_'+randomBytes(32).toString('base64');secrets.push(hookSecret);const nextPort=await freePort(),routeURL='http://127.0.0.1:'+nextPort+'/api/resend/webhook';
 next=spawn(process.execPath,[resolve(root,'node_modules/next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port',String(nextPort)],{cwd:app,env:{...safeEnv(),NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',NODE_OPTIONS:'--max-old-space-size=1536',NEXT_PUBLIC_SUPABASE_URL:sdkURL,SUPABASE_SERVICE_ROLE_KEY:jwt,RESEND_WEBHOOK_SECRET:hookSecret},detached:true,stdio:['ignore','pipe','pipe']});children.push(next);next.stdout.on('data',x=>serverLog+=x);next.stderr.on('data',x=>serverLog+=x);
 await wait(async()=>{const r=await fetch(routeURL,{method:'POST',body:'{}',signal:AbortSignal.timeout(5000)});return r.status===400;},'Next route');
 result.framework='Next local dev/webpack, exact production route/helper; not full Website deployment';result.service_role_via='Real locally signed HS256 JWT and PostgREST role switch; no anonymous grant';
 const sql=s=>owned.installer(s),q=s=>"'"+s.replaceAll("'","''")+"'",recipient=id=>id+'@example.invalid';
 const event=(id,type='email.bounced')=>({type,data:{email_id:'qa_'+id,to:[recipient(id)],bounce_type:'Hard'}});
 const post=async(id,e=event(id),bad=false)=>{const body=JSON.stringify(e),time=new Date();return fetch(routeURL,{method:'POST',body,headers:{'svix-id':'qa_receipt_'+id,'svix-timestamp':String(Math.floor(time.getTime()/1000)),'svix-signature':bad?'v1,invalid':new Webhook(hookSecret).sign('qa_receipt_'+id,time,body)},signal:AbortSignal.timeout(8000)});};
 const seed=id=>sql("insert into public.messages(provider,provider_message_id,status)values('resend',"+q('qa_'+id)+",'sent');");
 const count=(table,where)=>sql('select count(*)from public.'+table+' where '+where);
 const flag=(target,on)=>sql("insert into qa_guard.failpoints values("+q(target)+','+on+")on conflict(target)do update set enabled=excluded.enabled;");
 await check('real signed hard bounce saves receipt, suppression and message status',async()=>{await seed('normal');assert.equal((await post('normal')).status,200);assert.equal(await count('resend_webhook_events',"svix_id='qa_receipt_normal'"),'1');assert.equal(await count('suppression_list',"email_normalized='normal@example.invalid'"),'1');assert.equal(await sql("select status from public.messages where provider_message_id='qa_normal'"),'bounced');});
 await check('real duplicate replay preserves one source and suppression',async()=>{const r=await post('normal');assert.equal(r.status,200);assert.equal((await r.json()).duplicate,true);assert.equal(await count('resend_webhook_events',"svix_id='qa_receipt_normal'"),'1');assert.equal(await count('suppression_list',"email_normalized='normal@example.invalid'"),'1');});
 await check('signed conflicting receipt409 has no foreign-recipient effect',async()=>{const changed=event('normal');changed.data.to=['foreign@example.invalid'];assert.equal((await post('normal',changed)).status,409);assert.equal(await count('suppression_list',"email_normalized='foreign@example.invalid'"),'0');});
 await check('invalid signature400 persists no receipt',async()=>{assert.equal((await post('bad',event('bad'),true)).status,400);assert.equal(await count('resend_webhook_events',"svix_id='qa_receipt_bad'"),'0');});
 for(const [id,target]of [['suppfail','suppression_list'],['msgfail','messages'],['rpcfail','deliverability']])await check('real '+target+' failure500 then exact retry repairs once',async()=>{await seed(id);await flag(target,true);assert.equal((await post(id)).status,500);assert.equal(await count('resend_webhook_events','svix_id='+q('qa_receipt_'+id)),'1');await flag(target,false);assert.equal((await post(id)).status,200);assert.equal(await count('resend_webhook_events','svix_id='+q('qa_receipt_'+id)),'1');assert.equal(await count('suppression_list','email_normalized='+q(recipient(id))),'1');assert.equal(await sql('select status from public.messages where provider_message_id='+q('qa_'+id)),'bounced');});
 await check('real original-receipt SELECT denial500 leaves evidence untouched',async()=>{await seed('lookup');assert.equal((await post('lookup')).status,200);const original=await sql("select raw_payload::text from public.resend_webhook_events where svix_id='qa_receipt_lookup'");await sql('revoke select on public.resend_webhook_events from service_role;');try{assert.equal((await post('lookup')).status,500);}finally{await sql('grant select on public.resend_webhook_events to service_role;');}assert.equal(await sql("select raw_payload::text from public.resend_webhook_events where svix_id='qa_receipt_lookup'"),original);assert.equal(await count('suppression_list',"email_normalized='lookup@example.invalid'"),'1');});
 await check('real soft/transient bounces do not create permanent suppression',async()=>{for(const type of ['Soft','Transient']){const id='nonhard'+type.toLowerCase();await seed(id);const e=event(id);e.data.bounce_type=type;assert.equal((await post(id,e)).status,200);assert.equal(await count('suppression_list','email_normalized='+q(recipient(id))),'0');}});
 await check('real PostgREST delivered/bounce filters preserve terminal complaint',async()=>{await seed('nullable');await sql("update public.messages set status=null where provider_message_id='qa_nullable'");assert.equal((await post('nullable',event('nullable','email.delivered'))).status,200);assert.equal(await sql("select status from public.messages where provider_message_id='qa_nullable'"),'delivered');await seed('terminal');const delivered=event('terminal','email.delivered');assert.equal((await post('initialdelivery',delivered)).status,200);assert.equal((await post('terminal')).status,200);assert.equal((await post('initialdelivery',delivered)).status,200);assert.equal(await sql("select status from public.messages where provider_message_id='qa_terminal'"),'bounced');assert.equal((await post('complaint',event('terminal','email.complained'))).status,200);assert.equal((await post('terminal')).status,200);assert.equal(await sql("select status from public.messages where provider_message_id='qa_terminal'"),'complained');});
 await check('concurrent signed duplicates produce one receipt and one stop',async()=>{await seed('race');const responses=await Promise.all([post('race'),post('race')]);assert.ok(responses.every(r=>r.status===200));assert.equal(await count('resend_webhook_events',"svix_id='qa_receipt_race'"),'1');assert.equal(await count('suppression_list',"email_normalized='race@example.invalid'"),'1');});
 await check('all fictional operating controls remain disabled',async()=>{assert.equal(await sql("select count(*)from public.system_config where not master_enabled and not prospecting_enabled and not enrichment_enabled and outbound_mode='off' and not outbound_auto_paused"),'1');});
 result.status='passed';
}catch(e){result.status='failed';result.failure=scrub(e);process.exitCode=1;}
finally{
 const cleanup={};
 if(next?.pid){try{process.kill(-next.pid,'SIGTERM');}catch{}await pause(500);try{process.kill(-next.pid,'SIGKILL');}catch{}cleanup.next_process_group_stopped=true;}
 if(proxy){proxy.closeAllConnections();await new Promise(r=>proxy.close(r));cleanup.gateway_closed=true;}
 for(const [label,id]of [['rest',restId]])if(id){try{assert.equal(await docker(['inspect',id,'--format','{{index .Config.Labels "eddy.qa.owner"}}']),token);await docker(['rm','-f',id]);cleanup[label+'_removed']=true;}catch(e){cleanup[label+'_error']=scrub(e);}}
 if(owned)cleanup.private_cluster=await owned.close();
 if(utilityId){try{assert.equal(await docker(['inspect',utilityId,'--format','{{index .Config.Labels "eddy.qa.owner"}}']),token);await docker(['rm','-f',utilityId]);cleanup.utility_removed=true;}catch(e){cleanup.utility_error=scrub(e);}}
 if(dir){await rm(dir,{recursive:true,force:true});cleanup.owned_temporary_directory_removed=true;}
 result.cleanup=cleanup;result.server_log=scrub(serverLog).slice(-10000);if(cleanup.rest_error||cleanup.utility_error||cleanup.private_cluster===false){result.status='blocked';process.exitCode=1;}await save();
}
