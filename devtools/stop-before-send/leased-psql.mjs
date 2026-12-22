/** Private QA adapter only: persistent psql connection to a verified owned cluster.
 * No hosted URL, connection string, secret config or production adapter exists here. */
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {safeEnv} from '../qa-owned-postgres/owned-cluster.mjs';
const literal=x=>"'"+String(x).replaceAll("'","''")+"'";
export async function openPsqlSession(owned,label='handoff',{allowQueryErrors=false}={}){
 await owned.verify();
 const c=owned.cluster,abort=new AbortController();let active=null,buffer='',stderr='',closed=false,queue=Promise.resolve(),watch=null,watchBusy=false;
 const child=spawn('docker',['--context','desktop-linux','exec','-i','-u','postgres',c.container,'env','PGPASSWORD='+c.installerPassword,
  'psql','-h','127.0.0.1','-p',String(c.port),'-U','eddy_p2a_installer','-d',owned.database,'-X','-qAt','-v','ON_ERROR_STOP='+Number(!allowQueryErrors)],{env:safeEnv(),stdio:['pipe','pipe','pipe']});
 const fail=()=>{closed=true;clearInterval(watch);watch=null;abort.abort();if(active){clearTimeout(active.timer);active.reject(Error(c.scrub(stderr||'Owned psql connection lost')));active=null;}};
 child.stderr.on('data',x=>{stderr=(stderr+x).slice(-8192);});
 child.stdout.on('data',x=>{buffer+=x;let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end).replace(/\r$/,'');buffer=buffer.slice(end+1);if(active){if(line.startsWith(active.tag+' ')){const done=active;active=null;clearTimeout(done.timer);const code=line.slice(done.tag.length+1);if(code!=='00000')done.reject(Error(c.scrub('Owned SQL '+code+': '+stderr)));else done.resolve(done.lines.join('\n').trim());}else active.lines.push(line);}}});
 child.on('error',fail);child.on('close',fail);child.stdin.on('error',fail);
 const query=text=>{const next=queue.then(()=>new Promise((resolve,reject)=>{if(closed)return reject(Error('Owned psql session closed'));stderr='';const tag='EDDY_END_'+randomUUID().replaceAll('-','');const timer=setTimeout(()=>{abort.abort();child.kill('SIGTERM');fail();reject(Error('Owned psql query deadline'));},15000);timer.unref();active={tag,timer,resolve,reject,lines:[]};child.stdin.write(text.trimEnd().replace(/;+$/,'')+';\n\\echo '+tag+' :SQLSTATE\n');}));queue=next.catch(()=>{});return next;};
 const pid=Number(await query('select pg_backend_pid();'));if(!Number.isInteger(pid))throw Error('Owned backend identity missing');
 await query('set application_name='+literal('eddy_'+label)+';');
 return {query,pid,signal:abort.signal,
  cancel(){clearInterval(watch);watch=null;abort.abort();},
  startWatch(identity){watch=setInterval(async()=>{if(watchBusy||closed)return;watchBusy=true;try{const now=JSON.parse(await query("select json_build_object('pid',pg_backend_pid(),'transaction_id',txid_current()::text);"));if(now.pid!==identity.backend_id||now.transaction_id!==identity.transaction_id)abort.abort();}catch{abort.abort();}finally{watchBusy=false;}},100);watch.unref();},
  stopWatch(){clearInterval(watch);watch=null;},
  async close(){clearInterval(watch);watch=null;if(!closed){child.stdin.end('\\q\n');await new Promise(resolve=>{const t=setTimeout(()=>{child.kill('SIGTERM');resolve();},2000);child.once('close',()=>{clearTimeout(t);resolve();});});}closed=true;abort.abort();},
 };
}
export function handoffFactory(owned,{beforeAuthorize=async()=>{},afterAuthorize=async()=>{},sessions=new Set()}={}){
 return async()=>{
  const session=await openPsqlSession(owned,'handoff_'+randomUUID().slice(0,8));sessions.add(session);
  let identity,recipient,attempt,nonce;
  return {signal:session.signal,
   async begin(){await session.query("begin isolation level read committed;set local role service_role;set local statement_timeout='8s';set local lock_timeout='5s';set local idle_in_transaction_session_timeout='20s';");},
   async authorize(id,token,message){attempt=id;nonce=token;recipient=message.to;
    await beforeAuthorize(session);
    identity=JSON.parse(await session.query(`select public.lock_marketing_email_handoff(${literal(id)},${literal(token)},${literal(JSON.stringify(message))}::jsonb);`));
    if(identity.allowed===true){session.startWatch(identity);await afterAuthorize(session,identity);}
    return identity;
   },
   async verifyIdentity(){if(session.signal.aborted)return false;
    const r=JSON.parse(await session.query(`select json_build_object('pid',pg_backend_pid(),'transaction_id',txid_current()::text,
      'held',exists(select 1 from pg_locks where pid=pg_backend_pid() and locktype='advisory' and granted and objsubid=1
       and ((classid::bigint<<32)|objid::bigint)=hashtextextended('marketing-recipient:'||lower(btrim(${literal(recipient)})),0)),
      'claim',exists(select 1 from public.marketing_email_handoff_claims where attempt_id=${literal(attempt)} and token=${literal(nonce)} and state='in_flight'));`));
    return r.pid===session.pid&&r.pid===identity.backend_id&&r.transaction_id===identity.transaction_id&&r.held===true&&r.claim===true;
   },
   async commit(){session.stopWatch();await session.query('commit;');},
   async rollback(){session.stopWatch();await session.query('rollback;');},
   async close(){await session.close();sessions.delete(session);},
  };
 };
}
