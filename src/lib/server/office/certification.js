"use server";

import { evaluateBatch, paths, syntheticBatch } from "./certification-evidence";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { loadReleaseGuard } from "./release-guard";
import { audit, clean } from "./shared";


export async function startB2bCertification() {
  const user = await requireOfficeUser();
  const db = getSupabaseAdmin();
  const {data:run,error:runError}=await db.from("b2b_certification_runs").insert({started_by:user.email}).select("id").single();
  if(runError||!run) redirect("/office/certification?error=start_failed");
  const future=new Date(Date.now()+8*86400000);
  const year=future.getUTCFullYear()+Number(future.getUTCMonth()===11 && future.getUTCDate()>10);
  const eventDate=`${year}-12-10`;
  const rows=paths.map((source,index)=>{const submissionId=randomUUID();return {submission_id:submissionId,name:`Certification Buyer ${index+1}`,email:`cert+${run.id.slice(0,8)}-${index+1}@example.com`,email_normalized:`cert+${run.id.slice(0,8)}-${index+1}@example.com`,company:`Teamtastic Certification ${run.id.slice(0,8)}`,phone:"+1 555 010 0000",team_size:index===2?"150-300":"25-74",vibe:"high-energy",occasion:"Synthetic holiday certification",lead_source:source,status:"new",landing_page:index===0?"/virtual-holiday-party":index===1?"/virtual-year-end-team-celebration":"/virtual-holiday-party-for-large-groups",preferred_event_date:eventDate,alternate_event_date:`${year}-12-11`,event_timezone:"America/New_York",preferred_time:"2:00 PM",budget_range:index===2?"$5,000+":"$2,000-$5,000",package_interest:"Hosted 60-minute experience",decision_timeline:"this-week",context:{synthetic_test:true,certification_run_id:run.id,external_send:false,preferredEventDate:eventDate}};});
  const {data:leads,error}=await db.from("leads").insert(rows).select("id");
  if(error||leads?.length!==3){await db.from("b2b_certification_runs").update({status:"failed",failed_count:1,checkpoints:[{key:"lead_creation",passed:false,detail:error?.message||"Expected three leads"}],completed_at:new Date().toISOString()}).eq("id",run.id);redirect(`/office/certification?run=${run.id}&error=lead_creation_failed`);}
  await db.from("b2b_certification_runs").update({lead_ids:leads.map(x=>x.id)}).eq("id",run.id);
  await audit("start_b2b_certification",user,{run_id:run.id,lead_ids:leads.map(x=>x.id),synthetic_test:true,external_send:false});
  revalidatePath("/office/certification");
  redirect(`/office/certification?run=${run.id}&success=started`);
}

export async function verifyB2bCertification(formData) {
  const user=await requireOfficeUser(),runId=clean(formData.get("run_id"),50),db=getSupabaseAdmin();
  const stop=code=>redirect(`/office/certification?error=${code}`);
  const {data:run,error:runError}=await db.from("b2b_certification_runs").select("*").eq("id",runId).single();
  if(runError || !run || run.id!==runId || run.status!=="running") stop("run_missing");
  const {data:leads,error:leadError}=await db.from("leads").select("*").in("id",run.lead_ids||[]);
  if(leadError || !syntheticBatch(run,leads)) stop("crm_sync_pending");
  const first=leads.find(l=>l.id===run.lead_ids[0]);
  const token=runId.replaceAll("-","");
  const prospectIds=leads.map(x=>x.prospect_id);
  const intake=()=>Promise.all([
    db.from("notification_deliveries").select("lead_id,notification_type,status,provider_message_id").in("lead_id",run.lead_ids),
    db.from("tasks").select("prospect_id,source,fingerprint,due_at").in("prospect_id",prospectIds),
    db.from("deals").select("id,prospect_id,next_action,next_action_due_at,stage,client_id,event_id").in("prospect_id",prospectIds),
    db.from("messages").select("id").in("prospect_id",prospectIds).not("provider_message_id","is",null)
  ]);
  let stripeEventId=run.stripe_event_id;
  if(!stripeEventId){
    // The sales-only SLA view excludes synthetic intake. Never manufacture
    // tasks or make a deposit fixture to get past a missing intake check.
    const preliminary=await intake();
    if(preliminary.some(r=>r.error || !Array.isArray(r.data))) stop("evidence_unavailable");
    const [notifications,tasks,deals,messages]=preliminary.map(r=>r.data);
    const checks=evaluateBatch(run,leads,{notifications,tasks,deals,messages,payments:[],conversions:[]});
    const paymentChecks=new Set(["deposit_attribution","portal_handoff","duplicate_safety"]);
    if(checks.some(c=>!paymentChecks.has(c.key) && !c.passed)) stop("intake_unverified");
    const {data:payment,error}=await db.from("stripe_events").insert({
      stripe_event_id:`evt_cert_${token}`,stripe_session_id:`cs_test_cert_${token}`,
      lead_id:first.id,submission_id:first.submission_id,customer_email:first.email,
      amount_total:20000,currency:"usd",payment_status:"paid",checkout_mode:"payment",
      product_key:"hosted_event_deposit",paid_at:new Date().toISOString(),matched:true,alert_status:"sent"
    }).select("id").single();
    if(error || !payment?.id) stop("deposit_failed");
    stripeEventId=payment.id;
    const linked=await db.from("b2b_certification_runs").update({stripe_event_id:stripeEventId})
      .eq("id",runId).eq("status","running").is("stripe_event_id",null).select("id").single();
    if(linked.error || linked.data?.id!==runId) stop("deposit_failed");
    const conversion=await db.rpc("process_synthetic_paid_conversion",{p_stripe_event_id:stripeEventId});
    if(conversion.error || conversion.data?.synthetic_test!==true || conversion.data?.external_send!==false)
      stop("conversion_failed");
  }
  const [intakeResults,financialResults]=await Promise.all([intake(),Promise.all([
    db.from("deal_payments").select("deal_id,payment_kind,amount,currency").eq("stripe_event_id",stripeEventId),
    db.from("client_conversions").select("lead_id,prospect_id,deal_id,status,client_id,event_id").eq("stripe_event_id",stripeEventId),
    db.from("stripe_events").select("id").eq("id",stripeEventId).eq("lead_id",first.id)
      .eq("stripe_event_id",`evt_cert_${token}`).eq("stripe_session_id",`cs_test_cert_${token}`)
      .eq("submission_id",first.submission_id).eq("amount_total",20000).eq("currency","usd").eq("payment_status","paid")
  ])]);
  if([...intakeResults,...financialResults].some(result=>result.error || !Array.isArray(result.data)))
    stop("evidence_unavailable");
  const [{data:notifications},{data:tasks},{data:deals},{data:messages}]=intakeResults;
  const [{data:payments},{data:conversions},{data:events}]=financialResults;
  if(events.length!==1 || events[0].id!==stripeEventId) stop("deposit_failed");
  const checkpoints=evaluateBatch(run,leads,{notifications,tasks,deals,payments,conversions,messages});
  const failed=checkpoints.filter(x=>!x.passed).length,passed=checkpoints.length-failed;
  // The historical table only accepts zero in external_messages_sent. On an
  // unexpected send, preserve the failed checkpoint and never assert zero.
  const saved=await db.from("b2b_certification_runs").update({
    status:failed?"failed":"passed",checkpoints,passed_count:passed,failed_count:failed,
    completed_at:new Date().toISOString()
  }).eq("id",runId).eq("status","running").eq("stripe_event_id",stripeEventId).select("id").single();
  if(saved.error || saved.data?.id!==runId) stop("result_unconfirmed");
  await audit("verify_b2b_certification",user,{run_id:runId,passed,failed,provider_messages:messages.length,external_send:false});
  revalidatePath("/office/certification");revalidatePath("/office/launch");
  redirect(`/office/certification?run=${runId}&${failed?"error=checks_failed":"success=passed"}`);
}

export async function refreshFinalCertification(formData){const user=await requireOfficeUser(),db=getSupabaseAdmin(),id=clean(formData.get("id"),50);const {data,error}=await db.rpc("observe_final_production_certifications");await audit("refresh_final_certification",user,{certification_id:id,result:data},null,error?"failed":"completed",error?.message);revalidatePath("/office/final-certification");redirect(error?"/office/final-certification?error=refresh_failed":"/office/final-certification?success=refreshed");}

export async function signOffFinalCertification(formData) {
  const user=await requireOfficeUser(), db=getSupabaseAdmin(), id=clean(formData.get("id"),50);
  const guard=await loadReleaseGuard(db);
  if (!guard.canSign || guard.run!==id) redirect("/office/final-certification?error=signoff_blocked");
  const {data,error}=await db.rpc("sign_off_final_production_certification",{p_certification_id:id,p_actor:user.email});
  const passed=!error && data?.passed===true && data.certification_id===id;
  await audit("sign_off_final_certification",user,{certification_id:id,passed},null,passed?"completed":"failed",error?.message);
  revalidatePath("/office/final-certification");
  revalidatePath("/office/launch");
  redirect(passed?"/office/final-certification?success=signed_off":"/office/final-certification?error=signoff_blocked");
}

export async function recordFinalCertificationAttestation(formData){const user=await requireOfficeUser(),db=getSupabaseAdmin(),id=clean(formData.get("id"),50),key=clean(formData.get("evidence_key"),80),notes=clean(formData.get("notes"),2000),passed=formData.get("passed")==="on";const {data,error}=await db.rpc("record_final_certification_attestation",{p_certification_id:id,p_evidence_key:key,p_passed:passed,p_notes:notes,p_actor:user.email});await audit("record_final_certification_attestation",user,{certification_id:id,evidence_key:key,passed,result:data},null,error?"failed":"completed",error?.message);revalidatePath("/office/final-certification");redirect(error?"/office/final-certification?error=attestation_failed":"/office/final-certification?success=attestation_recorded");}
