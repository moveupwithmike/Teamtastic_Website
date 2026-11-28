// @vitest-environment node
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {beforeEach,expect,it,vi} from "vitest";
import {createSupabaseAdminMock} from "@/test/supabase-admin-mock";
import WorkPage from "./page";
import Dashboard from "./command-center/page";
import Activity from "./activity/page";
import Roi from "./roi/page";
const getOfficeDb=vi.fn();const registry={ready:true,isLiveRecord:()=>true,isLiveId:()=>true,isAfterBaseline:()=>true,isProductionId:()=>true};
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/office-auth",()=>({getOfficeDb:()=>getOfficeDb()}));
vi.mock("@/lib/server/office/live-records",()=>({loadLiveRecordFilter:async()=>registry,createLiveRecordFilter:()=>({...registry,ready:false})}));
vi.mock("../actions",()=>({saveCampaignAdSpend:()=>{},refreshMarketingRecommendations:()=>{},reviewMarketingRecommendation:()=>{},approveAndSendProposal:()=>{},createProposal:()=>{},reconcileProposalSend:()=>{},recordCallOutcome:()=>{},reviewOutreachDraft:()=>{}}));
vi.mock("./morning-brief/eddie-chat",()=>({default:()=>null}));
vi.mock("./command-center/command-center-controls",()=>({default:()=>null}));
vi.mock("./campaigns/sales-roi",()=>({SalesCampaignRoi:()=>null}));
vi.mock("./campaigns/outreach-evidence",()=>({default:()=>null}));
vi.mock("../office-ui",()=>({Card:({title,children})=><section><h3>{title}</h3>{children}</section>,KpiTile:({label,value})=><p>{label}: {value}</p>,Empty:({children})=><p>{children}</p>,ProspectLink:()=>null,formatDate:x=>x,formatMoney:x=>String(x),buttonClass:"button",inputClass:"input"}));
function database(failedTable=null,queueError=null){const tables=new Proxy({}, {get:(_,name)=>name===failedTable?{data:null,error:{message:"Private database failure"}}:{data:name==="system_config"?{}:name==="daily_reports"?null:[],error:null}});getOfficeDb.mockResolvedValue({db:createSupabaseAdminMock({tables,rpc:{get_daily_action_queue:{data:queueError?null:[],error:queueError},get_live_sales_totals:{data:{},error:null}}})});}
const params={searchParams:Promise.resolve({})};
beforeEach(()=>{registry.ready=true;database();});
it.each(["leads","messages","bookings","deal_payments","tasks"])("does not show dashboard zero totals when %s fails",async table=>{database(table);const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Business dashboard data unavailable");expect(html).not.toContain("The business at a glance");expect(html).not.toContain("Private database failure");});
it("does not show an empty activity timeline after a failed query",async()=>{database("agent_log");const html=renderToStaticMarkup(await Activity());expect(html).toContain("Activity could not be loaded");expect(html).not.toContain("No activity");expect(html).not.toContain("Private database failure");});
it("keeps a genuine empty activity feed available",async()=>{const html=renderToStaticMarkup(await Activity());expect(html).toContain("Overnight activity");expect(html).not.toContain('role="alert"');});
it("does not hide pending proposal approvals when the work query fails",async()=>{database("proposals");const html=renderToStaticMarkup(await WorkPage(params));expect(html).toContain("Daily work data unavailable");expect(html).not.toContain("What needs your attention");});
it("does not show an empty daily queue after an RPC failure",async()=>{database(null,{message:"Private database failure"});const html=renderToStaticMarkup(await WorkPage(params));expect(html).toContain("Daily work data unavailable");expect(html).not.toContain("Private database failure");});
it("does not report business totals when live record classification fails",async()=>{registry.ready=false;expect(renderToStaticMarkup(await Dashboard(params))).toContain("Business dashboard data unavailable");expect(renderToStaticMarkup(await WorkPage(params))).toContain("Daily work data unavailable");});
it("keeps the real empty owner dashboard usable",async()=>{const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("The business at a glance");expect(html).not.toContain("Business dashboard data unavailable");});
it("keeps the real empty daily work queue usable",async()=>{const html=renderToStaticMarkup(await WorkPage(params));expect(html).toContain("What needs your attention");expect(html).not.toContain("Daily work data unavailable");});

it.each([
 ["daily_reports","Daily briefing and approvals"],
 ["marketing_recommendations","Marketing performance"],
 ["growth_experiments","Market intelligence"],
 ["audience_snapshots","Market intelligence"],
 ["daily_growth_agendas","Market intelligence"],
 ["organic_opportunities","Market intelligence"],
 ["marketing_performance_snapshots","Market intelligence"],
 ["family_competitor_sources","Market intelligence"],
 ["family_competitor_research_runs","Market intelligence"],
 ["advertising_campaign_controls","Advertising controls"],
 ["system_config","Advertising controls"],
 ["eddie_action_receipts","Eddie’s work history"],
 ["marketing_asset_drafts","Eddie’s work history"],
 ["production_incidents","Eddie’s work history"],
 ["agent_log","Eddie’s work history"],
])("shows unavailable for the affected dashboard section when %s fails",async(table,title)=>{
 database(table);const html=renderToStaticMarkup(await Dashboard(params));
 expect(html).toContain(title+" unavailable");expect(html).toContain("The business at a glance");
 expect(html).toContain("Leads, bookings and revenue");expect(html).not.toContain("Private database failure");
});
it("keeps business totals but hides misleading campaign and family zeros after an ROI failure",async()=>{
 const db=createSupabaseAdminMock({rpc:{get_lead_source_roi:{data:null,error:{message:"Private failure"}},get_live_sales_totals:{data:{},error:null}}});
 getOfficeDb.mockResolvedValue({db});const html=renderToStaticMarkup(await Dashboard(params));
 expect(html).toContain("Sales funnel unavailable");expect(html).toContain("Family demand unavailable");expect(html).toContain("Marketing performance unavailable");expect(html).not.toContain("Every private inquiry in this window");expect(html).not.toContain("Private failure");
});
it("handles a rejected optional query without taking down healthy dashboard sections",async()=>{
 const db=createSupabaseAdminMock({tables:{production_incidents:()=>Promise.reject(Error("Private network failure"))},rpc:{get_live_sales_totals:{data:{},error:null}}});
 getOfficeDb.mockResolvedValue({db});const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Eddie’s work history unavailable");expect(html).toContain("Leads, bookings and revenue");expect(html).not.toContain("Private network failure");
});
it("handles a rejected activity query without displaying an empty timeline",async()=>{
 const db=createSupabaseAdminMock({tables:{agent_log:()=>Promise.reject(Error("Private network failure"))}});getOfficeDb.mockResolvedValue({db});
 const html=renderToStaticMarkup(await Activity());expect(html).toContain("Activity could not be loaded");expect(html).not.toContain("No agent or pipeline activity");
});
it("reports an audio signing failure while leaving the dashboard usable",async()=>{
 const db=createSupabaseAdminMock({tables:{daily_reports:{data:{voice_brief_status:"ready",audio_url:"private.mp3"},error:null}},storage:{"daily-report-audio":{createSignedUrl:()=>Promise.reject(Error("Private storage error"))}},rpc:{get_live_sales_totals:{data:{},error:null}}});getOfficeDb.mockResolvedValue({db});
 const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Daily briefing audio unavailable");expect(html).toContain("The business at a glance");expect(html).not.toContain("Private storage error");
});
it("does not claim there are no advertising costs when cost history fails",async()=>{
 database("campaign_ad_spend");const html=renderToStaticMarkup(await Roi(params));expect(html).toContain("Cost history could not be loaded");expect(html).not.toContain("No advertising costs recorded yet");expect(html).toContain("Campaign performance");expect(html).not.toContain("Private database failure");
});
it("keeps an actual empty cost history distinct from a failed load",async()=>{
 const html=renderToStaticMarkup(await Roi(params));expect(html).toContain("No advertising costs recorded yet");expect(html).not.toContain("Cost history could not be loaded");
});
it("does not show a customer queue when its secondary prospect lookup fails",async()=>{
 const db=createSupabaseAdminMock({tables:{messages:{data:[{prospect_id:"live_1",received_at:"2026-11-22T12:00:00Z"}],error:null},prospects:{data:null,error:{message:"Private lookup failure"}}},rpc:{get_daily_action_queue:{data:[],error:null}}});getOfficeDb.mockResolvedValue({db});
 const html=renderToStaticMarkup(await WorkPage(params));expect(html).toContain("Customer details cannot be verified");expect(html).not.toContain("Private lookup failure");
});

it("does not call an unverified configured reporting connection connected",async()=>{
 vi.stubEnv("GOOGLE_ANALYTICS_PROPERTY_ID","qa-property");vi.stubEnv("GOOGLE_MARKETING_REFRESH_TOKEN","qa-secret-do-not-render");
 try{const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Read-only configured");expect(html).not.toContain("Read-only connected");expect(html).not.toContain("qa-secret-do-not-render");}finally{vi.unstubAllEnvs()}
});
it.each([false,true])("only verifies a configured Search Console connection with a successful fresh report: error=%s",async(failed)=>{
 vi.stubEnv("GOOGLE_SEARCH_CONSOLE_SITE_URL","https://www.teamtastic.events/");vi.stubEnv("GOOGLE_MARKETING_REFRESH_TOKEN","qa-secret-do-not-render");
 try{const db=createSupabaseAdminMock({tables:{marketing_performance_snapshots:{data:{fetched_at:new Date().toISOString(),error:failed?"provider rejected":null},error:null}},rpc:{get_live_sales_totals:{data:{},error:null}}});getOfficeDb.mockResolvedValue({db});const html=renderToStaticMarkup(await Dashboard(params));if(failed)expect(html).not.toContain("Read-only verified");else expect(html).toContain("Read-only verified");expect(html).not.toContain("qa-secret-do-not-render");}finally{vi.unstubAllEnvs()}
});
it.each(["fresh","stale","wrong_account","provider_error","query_error"])("shows the Google Ads card from matching fresh report evidence: %s",async(mode)=>{
 vi.stubEnv("GOOGLE_ADS_CUSTOMER_ID","685-140-9318");
 vi.stubEnv("GOOGLE_ADS_DEVELOPER_TOKEN","");
 try{
  const snapshot={fetched_at:new Date(Date.now()-(mode==="stale"?72*3600000:0)).toISOString(),error:mode==="provider_error"?"private provider detail":null,metrics:{customer_id:mode==="wrong_account"?"9999999999":"6851409318",campaigns:[]}};
  const db=createSupabaseAdminMock({tables:{marketing_performance_snapshots:({calls})=>calls.some(c=>c.method==="eq"&&c.args[1]==="google_ads")?{data:snapshot,error:mode==="query_error"?{message:"private database detail"}:null}:{data:null,error:null}},rpc:{get_live_sales_totals:{data:{},error:null}}});
  getOfficeDb.mockResolvedValue({db});
  const html=renderToStaticMarkup(await Dashboard(params));
  const card=html.split('Google Ads</p>')[1]?.split('</div>')[0]||'';
  if(mode==="fresh")expect(card).toContain("Read-only verified");else expect(card).not.toContain("Read-only verified");
  expect(html).not.toContain("private provider detail");expect(html).not.toContain("private database detail");
 }finally{vi.unstubAllEnvs();}
});
