// @vitest-environment node
import {it,expect,vi} from "vitest";
import {createSupabaseAdminMock} from "@/test/supabase-admin-mock";
import {syntheticBatch,evaluateBatch} from "./certification-evidence";
import {verifyB2bCertification} from "./certification";

const {admin}=vi.hoisted(()=>({admin:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/supabase-admin",()=>({getSupabaseAdmin:admin}));
vi.mock("@/lib/server/office-auth",()=>({requireOfficeUser:async()=>({email:"owner@example.invalid"})}));
vi.mock("./shared",()=>({audit:vi.fn(),clean:v=>v}));
vi.mock("next/navigation",()=>({redirect:path=>{throw Error(path);}}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));

const at=minutes=>new Date(Date.UTC(2027,0,20)+minutes*60000).toISOString();
function scenario(){
  const run={id:"abcdabcd-1234-4000-9012-123456789001",status:"running",lead_ids:["a","b","c"],stripe_event_id:"fixture"};
  const leads=["holiday_party_money_page","year_end_celebration_page","large_holiday_event_page"].map((lead_source,i)=>{
    const email="cert+abcdabcd-"+(i+1)+"@example.com";
    return {id:run.lead_ids[i],lead_source,submission_id:"s"+i,prospect_id:"p"+i,email,email_normalized:email,
      preferred_event_date:"2027-12-10",event_timezone:"America/New_York",preferred_time:"14:00",
      budget_range:"fictional",decision_timeline:"this-week",created_at:at(0),
      context:{certification_run_id:run.id,synthetic_test:true,external_send:false}};
  });
  const tasks=leads.flatMap(l=>[["speed-to-lead",15],["december-risk",0],
    ...[1,3,7].map(n=>["followup:"+n,1440*n])].map(([kind,mins])=>({
    prospect_id:l.prospect_id,source:"holiday_sla",due_at:at(mins),fingerprint:"holiday:"+kind+":"+l.id})));
  const notifications=leads.flatMap(l=>["customer_confirmation","internal_email"].map(notification_type=>({
    lead_id:l.id,notification_type,status:"test_suppressed",provider_message_id:null})));
  const deals=leads.map((l,i)=>({id:"d"+i,prospect_id:l.prospect_id,next_action:"review",next_action_due_at:at(60),
    stage:i?"qualified":"deposit_paid",client_id:i?null:"client",event_id:i?null:"event"}));
  return {run,leads,tasks,notifications,deals,messages:[],
    payments:[{deal_id:"d0",amount:200,currency:"usd",payment_kind:"deposit"}],
    conversions:[{lead_id:"a",prospect_id:"p0",deal_id:"d0",status:"converted",client_id:"client",event_id:"event"}]};
}

for(const [key,breakEvidence] of Object.entries({
  three_capture_pages:s=>s.leads[1].lead_source=s.leads[0].lead_source,
  qualification_fields:s=>s.leads[1].event_timezone="",
  crm_sync:s=>s.leads[1].prospect_id=s.leads[0].prospect_id,
  deal_creation:s=>s.deals[2].prospect_id="p0",
  notifications:s=>s.notifications[0]=s.notifications[1],
  response_tasks:s=>s.tasks[0].due_at=at(16),
  followups:s=>s.tasks[2]=s.tasks[4],
  december_risk:s=>s.tasks[1].prospect_id="p2",
  deposit_attribution:s=>s.payments[0].amount=199,
  portal_handoff:s=>s.conversions[0].event_id="unrelated",
  duplicate_safety:s=>s.payments.push(s.payments[0]),
  zero_external_messages:s=>s.messages.push({id:"simulated"})
})){
  it("blocks a false pass for "+key,()=>{
    const s=scenario(); breakEvidence(s);
    expect(evaluateBatch(s.run,s.leads,s).find(c=>c.key===key).passed).toBe(false);
  });
}

function mock(s,missing){
  const updates=[];
  const tables={b2b_certification_runs:({calls})=>{
    const u=calls.find(c=>c.method==="update");
    if(!u)return {data:s.run};
    updates.push(u.args[0]);
    return missing==="write"?{data:null,error:{}}:{data:{id:s.run.id}};
  }};
  for(const [key,data] of Object.entries({leads:[...s.leads].reverse(),tasks:s.tasks,deals:s.deals,
    notification_deliveries:s.notifications,messages:s.messages,deal_payments:s.payments,
    client_conversions:s.conversions,stripe_events:[{id:"fixture"}]})){
    tables[key]=key===missing?{data:null,error:{}}:{data};
  }
  if(!s.run.stripe_event_id) tables.stripe_events=({calls})=>{
    const insert=calls.find(c=>c.method==="insert");
    if(!insert)return {data:[{id:"fixture"}]};
    expect(insert.args[0]).toMatchObject({lead_id:"a",amount_total:20000,stripe_event_id:"evt_cert_"+s.run.id.replaceAll("-","")});
    return {data:{id:"fixture"}};
  };
  const db=createSupabaseAdminMock({tables,rpc:{process_synthetic_paid_conversion:{
    data:{synthetic_test:true,external_send:missing==="unsafe"}}}});
  admin.mockReturnValue(db);
  return {db,updates,verify:()=>verifyB2bCertification({get:()=>s.run.id})};
}
it("evaluates twelve checks without contacting a provider or generating a second deposit",async()=>{
  const s=scenario(), m=mock(s);
  await expect(m.verify()).rejects.toThrow("success=passed");
  expect(m.db.rpc).not.toHaveBeenCalled();
  expect(m.updates).toHaveLength(1);
  expect(m.updates[0]).toMatchObject({passed_count:12,failed_count:0,status:"passed"});
  expect(new Set(m.updates[0].checkpoints.map(c=>c.key)).size).toBe(12);
});
it("the current sales-only task filter leaves synthetic task evidence incomplete",async()=>{
  const s=scenario();s.tasks=[];
  const m=mock(s);
  await expect(m.verify()).rejects.toThrow("error=checks_failed");
  expect(m.updates[0].checkpoints.filter(c=>!c.passed).map(c=>c.key))
    .toEqual(["response_tasks","followups","december_risk"]);
});
it.each(["notification_deliveries","tasks","deals","messages","deal_payments","client_conversions","stripe_events","write"])(
  "never reports success for an unavailable %s result",async key=>{
    const m=mock(scenario(),key);
    await expect(m.verify()).rejects.toThrow(key==="write"?"result_unconfirmed":"evidence_unavailable");
    if(key!=="write")expect(m.updates).toEqual([]);
  });
it("rejects mixed runs, real identities, missing suppression and repeated submissions before creating a payment",async()=>{
  for(const change of [s=>s.leads[0].context.synthetic_test=false,s=>s.leads[1].context.external_send=true,
    s=>s.leads[1].context.certification_run_id="other",s=>s.leads[1].email="outside@example.invalid",
    s=>s.leads[1].submission_id=s.leads[0].submission_id]){
    const s=scenario();s.run.stripe_event_id=null;change(s);
    expect(syntheticBatch(s.run,s.leads)).toBe(false);
    const m=mock(s);
    await expect(m.verify()).rejects.toThrow("crm_sync_pending");
    expect(m.db.from).not.toHaveBeenCalledWith("stripe_events");
    expect(m.db.rpc).not.toHaveBeenCalled();
  }
});

it("stops before generating synthetic payment records when the isolated intake evidence is missing",async()=>{
  const s=scenario();s.run.stripe_event_id=null;s.tasks=[];
  const m=mock(s);
  await expect(m.verify()).rejects.toThrow("intake_unverified");
  expect(m.db.from).not.toHaveBeenCalledWith("stripe_events");
  expect(m.db.rpc).not.toHaveBeenCalled();
});
it.each(["controlled","unsafe"])("requires delivery suppression on a new %s conversion fixture",async mode=>{
  const s=scenario();s.run.stripe_event_id=null;
  const m=mock(s,mode);
  await expect(m.verify()).rejects.toThrow(mode==="controlled"?"success=passed":"conversion_failed");
  expect(m.db.rpc).toHaveBeenCalledExactlyOnceWith("process_synthetic_paid_conversion",{p_stripe_event_id:"fixture"});
  expect(m.updates.at(-1).status).toBe(mode==="controlled"?"passed":undefined);
});
