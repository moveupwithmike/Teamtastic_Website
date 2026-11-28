// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
const mocks=vi.hoisted(()=>({admin:vi.fn(),audit:vi.fn()}));
vi.mock("@/lib/server/supabase-admin",()=>({getSupabaseAdmin:()=>mocks.admin()}));
vi.mock("@/lib/server/office-auth",()=>({requireOfficeUser:async()=>({email:"owner@example.com"})}));
vi.mock("next/navigation",()=>({redirect:(path)=>{throw Error(`REDIRECT:${path}`);}}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("./shared",()=>({audit:(...args)=>mocks.audit(...args),clean:(v,n=5000)=>String(v||"").trim().slice(0,n)}));
vi.mock("@/lib/server/organic-intent",()=>({scoreOrganicIntent:()=>({score:90,reasons:[],confidence:.9}),organicFingerprint:()=>"fingerprint",recommendLandingPage:()=>"/virtual-holiday-party",createHelpfulDraft:()=>({bodyText:"Helpful",trackedUrl:"https://www.teamtastic.events/qa?utm_content=token"})}));
import {createOrganicOpportunity,updateOrganicSourceConfig} from "./organic";
const form=(data)=>{const f=new FormData();for(const [k,v]of Object.entries(data))f.set(k,String(v));return f;};
beforeEach(()=>vi.clearAllMocks());
describe("organic write recovery",()=>{
 it.each(["saved","draft_error","unconfirmed","duplicate","protected","source_error","config_error"])("manual intake: %s",async(scenario)=>{
  const db=createSupabaseAdminMock({tables:{organic_sources:{data:{id:"source"},error:scenario==="source_error"?{message:"missing source"}:null},system_config:{data:{organic_min_draft_score:80},error:scenario==="config_error"?{message:"config unavailable"}:null},organic_opportunities:({calls})=>({data:scenario==="duplicate"&&calls.some(c=>c.method==="upsert")?null:{id:"opportunity",intent_score:90,tracking_token:"token"},error:null})},rpc:{save_organic_review_draft:{data:scenario==="unconfirmed"?null:scenario==="protected"?{saved:false,reason:"opportunity_not_draftable"}:{saved:true},error:scenario==="draft_error"?{message:"draft write failed"}:null}}});mocks.admin.mockReturnValue(db);
  const fail=["draft_error","unconfirmed"].includes(scenario)?"draft_save_failed":["source_error","config_error"].includes(scenario)?"create_failed":null;
  await expect(createOrganicOpportunity(form({source_url:"https://example.invalid/qa",excerpt:"Need a team event"}))).rejects.toThrow(`REDIRECT:/office/organic?${fail?"error="+fail:"success=created"}`);
  expect(db.rpc).toHaveBeenCalledTimes(["source_error","config_error"].includes(scenario)?0:1);
  expect(db.from.mock.calls.map(c=>c[0])).not.toContain("organic_response_drafts");
  if(scenario==="duplicate")expect(db.from.mock.calls.filter(c=>c[0]==="organic_opportunities")).toHaveLength(2);
 });
 it.each(["saved","zero_rows","query_error"])("source settings: %s",async(scenario)=>{
  mocks.admin.mockReturnValue(createSupabaseAdminMock({tables:{organic_sources:{data:scenario==="zero_rows"?null:{id:"source"},error:scenario==="query_error"?{message:"write failed"}:null}}}));
  await expect(updateOrganicSourceConfig(form({queries:"team event",minimum_capture_score:45,maximum_post_age_days:30}))).rejects.toThrow(`REDIRECT:/office/organic?${scenario==="saved"?"success=source_config_saved":"error=source_config_failed"}`);
  expect(mocks.audit).toHaveBeenCalledWith("update_organic_source_config",expect.anything(),expect.anything(),null,scenario==="saved"?"completed":"failed",scenario==="saved"?null:expect.anything());
 });
});
