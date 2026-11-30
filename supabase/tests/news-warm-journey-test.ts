import { handleSignalCollection } from '../functions/collect-phase3-signals/handler.ts';
function assert(value:unknown,message:string):asserts value{if(!value)throw Error(message);}
export async function newsSignalFixture(companyName="EDDY QA Signal Company"){
 const company={id:crypto.randomUUID(),name:companyName,metadata:{synthetic_test:true}},sourceId=crypto.randomUUID(),runId=crypto.randomUUID();
 const signals:any[]=[];const fingerprints=new Set<string>();let companyCheckpoint:any;let fetched=0;
 const db={rpc:async()=>({data:{allowed:true},error:null}),from(table:string){let write:any;const q:any={};for(const method of ['select','eq','in','or','order','limit','single','maybeSingle'])q[method]=()=>q;for(const method of ['insert','update','upsert'])q[method]=(value:any)=>{write={method,value};return q;};
 q.then=(done:any)=>{let data:any={id:'saved'};
  if(table==='system_config')data={master_enabled:true,phase3_research_enabled:true,phase3_signal_company_limit:1};
  if(table==='signal_sources')data={id:sourceId,enabled:true,config:{}};
  if(table==='source_runs')data={id:runId};
  if(table==='companies'&&!write)data=[company];
  if(table==='companies'&&write){companyCheckpoint=write.value;data={id:company.id};}
  if(table==='signals'){if(fingerprints.has(write.value.fingerprint))data=null;else{fingerprints.add(write.value.fingerprint);signals.push(write.value);data={id:crypto.randomUUID()};}}
  return Promise.resolve(done({data,error:null}));};return q;}};
 const response=await handleSignalCollection(new Request('https://example.invalid/qa',{method:'POST'}),{authorize:async()=>null,createClient:()=>db,fetcher:async()=>{fetched++;return Response.json({articles:[
  {title:company.name+' opens new office',url:'https://news.example.invalid/office',language:'English'},
  {title:company.name+' plans a team offsite',url:'https://news.example.invalid/offsite',language:'English'},
  {title:company.name+' opens new office',url:'https://syndicated.example.invalid/copy',language:'English'},
  {title:company.name+'ology opens new office',url:'https://news.example.invalid/wrong-company',language:'English'},
  {title:'Other Company announces hiring',url:'https://news.example.invalid/unrelated',language:'English'},
 ]});}} as never);
 const result=await response.json();assert(response.status===200&&result.created===2&&result.duplicates===1&&result.irrelevant===2,'expected company/event signals and honest counts');
 assert(fetched===1&&signals.length===2,'one synthetic request and two distinct signals');
 assert(signals.some(s=>s.signal_type==='office_expansion'),'company signal captured');
 assert(signals.some(s=>s.signal_type==='event_offsite'&&s.intent_kind==='company_activity'&&s.event_type==='offsite'),'event remains public company activity, not confirmed demand');
 assert(companyCheckpoint.metadata.synthetic_test&&companyCheckpoint.metadata.signal_checked_at,'checkpoint preserves existing company metadata');
 return {company,sourceId,runId,signals,companyCheckpoint,result};
}
Deno.test('successful news capture maps relevant company/event evidence and deduplicates syndicated stories',async()=>{await newsSignalFixture();});
if(import.meta.main){if(!Deno.args[0])throw Error('Provide a QA fixture output path');await Deno.writeTextFile(Deno.args[0],JSON.stringify(await newsSignalFixture(Deno.args[1]),null,2)+'\n');console.log('Synthetic news fixture prepared; no live provider request.');}
