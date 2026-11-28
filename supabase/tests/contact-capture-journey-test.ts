import { handleApolloDiscovery } from '../functions/discover-apollo-candidates/handler.ts';
import { handleApolloEnrichment } from '../functions/process-apollo-enrichment/handler.ts';
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }

// Actual worker mapping with synthetic provider responses. The emitted snapshots
// are replayed through the live database finalizer inside a rolled-back transaction.
export async function contactCaptureFixture() {
  const tag=crypto.randomUUID();
  const campaign={id:crypto.randomUUID(),approved_at:'2026-11-27',research_status:'researching',candidate_limit:2,targeting:{titles:['HR Director'],seniorities:['director'],locations:['United States'],employee_min:25,employee_max:250}};
  const discoveryRun=crypto.randomUUID(),enrichmentRun=crypto.randomUUID();
  const personId='qa-contact-'+tag,domain='qa-contact-'+tag+'.invalid';
  const snapshots:Record<string,any[]>={};const calls:string[]=[];
  let kind:'discovery'|'enrichment'='discovery';
  const db={from(table:string){
    const q:any={};for(const method of ['select','eq','in','order','limit','single','maybeSingle','insert','update','upsert'])q[method]=()=>q;
    q.then=(done:any)=>Promise.resolve(done({data:table==='system_config'?{master_enabled:true,phase3_apollo_discovery_enabled:true,phase3_enrichment_enabled:true,active_sales_campaign_id:campaign.id}:table==='source_runs'?{id:kind==='discovery'?discoveryRun:enrichmentRun}:table==='apollo_provider_attempts'?[]:null,error:null}));return q;
  },rpc(name:string,args:any){
    if(name==='begin_apollo_provider_attempt')return Promise.resolve({data:{allowed:true,campaign,page:1,limit:1,requests:[{id:crypto.randomUUID(),apollo_candidates:{apollo_person_id:personId}}]},error:null});
    if(name==='record_apollo_provider_result'){snapshots[kind]=args.p_response;return Promise.resolve({data:null,error:null});}
    if(name==='finalize_apollo_provider_result')return Promise.resolve({data:kind==='discovery'?{created:1}:{completed:1},error:null});
    throw Error('Unexpected RPC '+name);
  }};
  const old=Deno.env.get('APOLLO_API_KEY');Deno.env.set('APOLLO_API_KEY','synthetic-fixture-only');
  try {
    const dependencies={authorize:async()=>null,createClient:()=>db,fetcher:async(input:any,init:any)=>{
      const url=new URL(String(input));calls.push(url.pathname);
      if(kind==='discovery'){
        assert(url.searchParams.get('per_page')==='1','search must retain one-result bound');
        // Current API Search exposes only first name, masked surname and availability.
        return Response.json({people:[{id:personId,first_name:'QA',last_name_obfuscated:'Co***t',title:'HR Director',has_email:true,organization:{name:'EDDY QA Capture Company'}},{id:'outside-result-bound'}]});
      }
      assert(url.searchParams.get('reveal_personal_emails')==='false'&&url.searchParams.get('reveal_phone_number')==='false','no personal data reveal');
      assert(JSON.parse(init.body).details[0].id===personId,'enrich the discovered identity');
      return Response.json({matches:[{id:personId,first_name:'QA',last_name:'Contact',name:'EDDY QA Capture Contact',email:' QA@'+domain.toUpperCase()+' ',email_status:'verified',title:'HR Director',phone_numbers:['MUST NOT BE STORED'],organization:{name:'EDDY QA Capture Company',website_url:'https://www.'+domain+'/about',estimated_num_employees:100}},{id:'unclaimed',email:'ignore@example.invalid'}]});
    }};
    const request=()=>new Request('https://example.invalid/qa',{method:'POST',body:'{}'});
    assert((await handleApolloDiscovery(request(),dependencies as never)).status===200,'discovery mapping failed');
    kind='enrichment';assert((await handleApolloEnrichment(request(),dependencies as never)).status===200,'enrichment mapping failed');
  } finally {if(old===undefined)Deno.env.delete('APOLLO_API_KEY');else Deno.env.set('APOLLO_API_KEY',old);}
  assert(snapshots.discovery.length===1&&snapshots.discovery[0].apollo_person_id===personId,'capture only bounded person');
  assert(!snapshots.discovery[0].last_name&&!('email' in snapshots.discovery[0]),'do not invent revealed identity/contact data');
  assert(snapshots.enrichment.length===1&&snapshots.enrichment[0].id===personId,'ignore unclaimed enrichment');
  assert(!('phone_numbers' in snapshots.enrichment[0]),'discard phone data from provider response');
  return {campaign,discoveryRun,enrichmentRun,personId,domain,email:'qa@'+domain,snapshots,provider_calls_simulated:calls.length};
}
Deno.test('realistic search result maps into an enrichment receipt without invented contact details',async()=>{await contactCaptureFixture();});
if(import.meta.main){const output=Deno.args[0];if(!output)throw Error('Provide a synthetic fixture output path');await Deno.writeTextFile(output,JSON.stringify(await contactCaptureFixture(),null,2)+'\n');console.log('Synthetic worker snapshots prepared; no provider or database request.');}
