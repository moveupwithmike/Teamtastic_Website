import {authorizeWebhook,serviceClient} from "../_shared/runtime.ts";
// One owner-approved provider-only test. A fixed primary-key claim prevents
// repeat billing, including concurrent calls and uncertain provider responses.
const RUN_ID="64965fde-64ac-4ed6-a341-9833e83dfd89";
const APPROVED_EMAIL_HASH="90d9f99d5813fb2fe459df1dbb27c5110af48d535ffb0d42f06f0f49880b0d30";
export async function handleApprovedEnrichment(request:Request,deps={authorize:authorizeWebhook,createClient:serviceClient,fetcher:fetch,env:(k:string)=>Deno.env.get(k)}){
 const denied=await deps.authorize(request,"APOLLO_DISCOVERY_WEBHOOK_SECRET");if(denied)return denied;
 const body=await request.json().catch(()=>null),email=String(body?.email||"").trim().toLowerCase();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(email)))).map(n=>n.toString(16).padStart(2,"0")).join("");
 if(hash!==APPROVED_EMAIL_HASH)return Response.json({error:"only_exact_owner_approved_contact_allowed"},{status:400});
 const key=deps.env("APOLLO_API_KEY");if(!key)return Response.json({error:"provider_key_missing"},{status:503});
 const db=deps.createClient();const decision={qa:true,provider_only:true,owner_approved:true,contacts_saved:0,email_sent:0,automatic_enrichment_enabled:false};
 const claim=await db.from("source_runs").insert({id:RUN_ID,run_type:"apollo_enrichment",provider:"apollo",status:"started",decision});
 if(claim.error)return Response.json({error:"claim_unavailable_or_already_attempted",resubmitted:false},{status:409});
 let summary:any={...decision,run_id:RUN_ID,provider_attempted:true,uncertain:true};
 try{
  const url="https://api.apollo.io/api/v1/people/bulk_match?reveal_personal_emails=false&reveal_phone_number=false";
  const r=await deps.fetcher(url,{method:"POST",headers:{"x-api-key":key,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({details:[{email}]}),redirect:"error",signal:AbortSignal.timeout(25000)});
  const payload=await r.json().catch(()=>null);const matches=Array.isArray(payload?.matches)?payload.matches:Array.isArray(payload?.people)?payload.people:null;
  const found=matches?.filter((p:any)=>p&&typeof p==="object")||[];
  summary={...summary,http:r.status,uncertain:false,endpoint_passed:r.ok&&matches!==null,match_count:found.length,requested_contacts:1,matching_email_returned:found.some((p:any)=>String(p.email||"").toLowerCase()===email),phone_or_personal_reveal_requested:false};
 }catch{summary.reason="provider_outcome_uncertain_do_not_resubmit";}
 // Never persist personal provider fields or create a marketing contact.
 const saved=await db.from("source_runs").update({status:summary.endpoint_passed?"completed":"failed",completed_at:new Date().toISOString(),records_scanned:1,records_created:0,records_updated:0,decision:summary}).eq("id",RUN_ID).select("id").single();
 if(saved.error||!saved.data)return Response.json({...summary,error:"receipt_save_failed_do_not_resubmit"},{status:503});
 return Response.json(summary,{status:summary.endpoint_passed?200:502});
}
