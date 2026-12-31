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
vi.mock("@/lib/server/office/live-records",async importOriginal=>({...await importOriginal(),loadLiveRecordFilter:async()=>registry,createLiveRecordFilter:()=>({...registry,ready:false})}));
vi.mock("../actions",()=>({completeResearchReview:()=>{},saveCampaignAdSpend:()=>{},refreshMarketingRecommendations:()=>{},reviewMarketingRecommendation:()=>{},approveAndSendProposal:()=>{},createProposal:()=>{},reconcileProposalSend:()=>{},recordCallOutcome:()=>{},reviewOutreachDraft:()=>{}}));
vi.mock("./morning-brief/eddie-chat",()=>({default:()=>null}));
vi.mock("./command-center/command-center-controls",()=>({default:()=>null}));
vi.mock("./campaigns/sales-roi",()=>({SalesCampaignRoi:()=>null}));
vi.mock("./campaigns/outreach-evidence",()=>({default:()=>null}));
vi.mock("../office-ui",()=>({Card:({title,children})=><section><h3>{title}</h3>{children}</section>,KpiTile:({label,value})=><p>{label}: {value}</p>,Empty:({children})=><p>{children}</p>,ProspectLink:()=>null,formatDate:x=>x,formatMoney:x=>String(x),buttonClass:"button",inputClass:"input"}));
function database(failedTable=null,queueError=null){const tables=new Proxy({}, {get:(_,name)=>name===failedTable?{data:null,error:{message:"Private database failure"}}:{data:name==="system_config"?{}:name==="daily_reports"?null:[],error:null}});getOfficeDb.mockResolvedValue({db:officeDb({tables,rpc:{get_lead_source_roi:{data:emptyRoi,error:null},get_daily_action_queue:{data:queueError?null:[],error:queueError},get_live_sales_totals:{data:{},error:null}}})});}
const params={searchParams:Promise.resolve({})};
beforeEach(()=>{registry.ready=true;database();});
it.each(["eddy_sales_leads","eddy_sales_messages","eddy_sales_bookings","eddy_sales_tasks"])("does not show dashboard zero totals when %s fails",async table=>{database(table);const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Business dashboard data unavailable");expect(html).not.toContain("The business at a glance");expect(html).not.toContain("Private database failure");});
it("does not show an empty activity timeline after a failed query",async()=>{database("agent_log");const html=renderToStaticMarkup(await Activity());expect(html).toContain("Activity could not be loaded");expect(html).not.toContain("No activity");expect(html).not.toContain("Private database failure");});
it("keeps a genuine empty activity feed available",async()=>{const html=renderToStaticMarkup(await Activity());expect(html).toContain("Overnight activity");expect(html).not.toContain('role="alert"');});
it("does not hide pending proposal approvals when the work query fails",async()=>{database("eddy_sales_proposals");const html=renderToStaticMarkup(await WorkPage(params));expect(html).toContain("Daily work data unavailable");expect(html).not.toContain("What needs your attention");});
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
 const db=officeDb({rpc:{get_lead_source_roi:{data:null,error:{message:"Private failure"}},get_live_sales_totals:{data:{},error:null}}});
 getOfficeDb.mockResolvedValue({db});const html=renderToStaticMarkup(await Dashboard(params));
 expect(html).toContain("Sales funnel unavailable");expect(html).toContain("Family demand unavailable");expect(html).toContain("Marketing performance unavailable");expect(html).not.toContain("Every private inquiry in this window");expect(html).not.toContain("Private failure");
});
it("handles a rejected optional query without taking down healthy dashboard sections",async()=>{
 const db=officeDb({tables:{production_incidents:()=>Promise.reject(Error("Private network failure"))},rpc:{get_live_sales_totals:{data:{},error:null}}});
 getOfficeDb.mockResolvedValue({db});const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Eddie’s work history unavailable");expect(html).toContain("Leads, bookings and revenue");expect(html).not.toContain("Private network failure");
});
it("handles a rejected activity query without displaying an empty timeline",async()=>{
 const db=officeDb({tables:{agent_log:()=>Promise.reject(Error("Private network failure"))}});getOfficeDb.mockResolvedValue({db});
 const html=renderToStaticMarkup(await Activity());expect(html).toContain("Activity could not be loaded");expect(html).not.toContain("No agent or pipeline activity");
});
it("reports an audio signing failure while leaving the dashboard usable",async()=>{
 const db=officeDb({tables:{daily_reports:{data:{voice_brief_status:"ready",audio_url:"private.mp3"},error:null}},storage:{"daily-report-audio":{createSignedUrl:()=>Promise.reject(Error("Private storage error"))}},rpc:{get_live_sales_totals:{data:{},error:null}}});getOfficeDb.mockResolvedValue({db});
 const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Daily briefing audio unavailable");expect(html).toContain("The business at a glance");expect(html).not.toContain("Private storage error");
});
it("does not claim there are no advertising costs when cost history fails",async()=>{
 database("campaign_ad_spend");const html=renderToStaticMarkup(await Roi(params));expect(html).toContain("Cost history could not be loaded");expect(html).not.toContain("No advertising costs recorded yet");expect(html).toContain("Campaign performance");expect(html).not.toContain("Private database failure");
});
it("keeps an actual empty cost history distinct from a failed load",async()=>{
 const html=renderToStaticMarkup(await Roi(params));expect(html).toContain("No advertising costs recorded yet");expect(html).not.toContain("Cost history could not be loaded");
});
it("does not show a customer queue when its secondary prospect lookup fails",async()=>{
 const db=officeDb({tables:{eddy_sales_messages:{data:[{prospect_id:"live_1",received_at:"2026-11-22T12:00:00Z"}],error:null},eddy_sales_prospects:{data:null,error:{message:"Private lookup failure"}}},rpc:{get_daily_action_queue:{data:[],error:null}}});getOfficeDb.mockResolvedValue({db});
 const html=renderToStaticMarkup(await WorkPage(params));expect(html).toContain("Customer details cannot be verified");expect(html).not.toContain("Private lookup failure");
});

it("does not call an unverified configured reporting connection connected",async()=>{
 vi.stubEnv("GOOGLE_ANALYTICS_PROPERTY_ID","qa-property");vi.stubEnv("GOOGLE_MARKETING_REFRESH_TOKEN","qa-secret-do-not-render");
 try{const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Read-only configured");expect(html).not.toContain("Read-only connected");expect(html).not.toContain("qa-secret-do-not-render");}finally{vi.unstubAllEnvs()}
});
it.each([false,true])("only verifies a configured Search Console connection with a successful fresh report: error=%s",async(failed)=>{
 vi.stubEnv("GOOGLE_SEARCH_CONSOLE_SITE_URL","https://www.teamtastic.events/");vi.stubEnv("GOOGLE_MARKETING_REFRESH_TOKEN","qa-secret-do-not-render");
 try{const db=officeDb({tables:{marketing_performance_snapshots:{data:{fetched_at:new Date().toISOString(),error:failed?"provider rejected":null},error:null}},rpc:{get_live_sales_totals:{data:{},error:null}}});getOfficeDb.mockResolvedValue({db});const html=renderToStaticMarkup(await Dashboard(params));if(failed)expect(html).not.toContain("Read-only verified");else expect(html).toContain("Read-only verified");expect(html).not.toContain("qa-secret-do-not-render");}finally{vi.unstubAllEnvs()}
});
it.each(["fresh","stale","wrong_account","provider_error","query_error"])("shows the Google Ads card from matching fresh report evidence: %s",async(mode)=>{
 vi.stubEnv("GOOGLE_ADS_CUSTOMER_ID","685-140-9318");
 vi.stubEnv("GOOGLE_ADS_DEVELOPER_TOKEN","");
 try{
  const snapshot={fetched_at:new Date(Date.now()-(mode==="stale"?72*3600000:0)).toISOString(),error:mode==="provider_error"?"private provider detail":null,metrics:{customer_id:mode==="wrong_account"?"9999999999":"6851409318",campaigns:[]}};
  const db=officeDb({tables:{marketing_performance_snapshots:({calls})=>calls.some(c=>c.method==="eq"&&c.args[1]==="google_ads")?{data:snapshot,error:mode==="query_error"?{message:"private database detail"}:null}:{data:null,error:null}},rpc:{get_live_sales_totals:{data:{},error:null}}});
  getOfficeDb.mockResolvedValue({db});
  const html=renderToStaticMarkup(await Dashboard(params));
  const card=html.split('Google Ads</p>')[1]?.split('</div>')[0]||'';
  if(mode==="fresh")expect(card).toContain("Read-only verified");else expect(card).not.toContain("Read-only verified");
  expect(html).not.toContain("private provider detail");expect(html).not.toContain("private database detail");
 }finally{vi.unstubAllEnvs();}
});

const emptyRoi={summary:{visitors:0,leads:0,qualified_leads:0,discovery_calls:0,proposals_sent:0,deposits:0,revenue:0,spend_cents:0,roas:null},campaigns:[]};
it.each([null,{}, {summary:{},campaigns:[]},{...emptyRoi,campaigns:null}])("does not display missing ROI evidence as zero activity: %j",async(data)=>{
 getOfficeDb.mockResolvedValue({db:officeDb({rpc:{get_lead_source_roi:{data,error:null},get_live_sales_totals:{data:{},error:null}}})});
 const roi=renderToStaticMarkup(await Roi(params));expect(roi).toContain("Reporting unavailable");expect(roi).not.toContain("No campaign activity");expect(roi).not.toContain("Visitors</h3>");
 const dashboard=renderToStaticMarkup(await Dashboard(params));expect(dashboard).toContain("Marketing performance unavailable");expect(dashboard).toContain("Sales funnel unavailable");
});
it("preserves verified empty ROI results",async()=>{
 getOfficeDb.mockResolvedValue({db:officeDb({rpc:{get_lead_source_roi:{data:emptyRoi,error:null},get_live_sales_totals:{data:{},error:null}}})});
 const html=renderToStaticMarkup(await Roi(params));expect(html).toContain("No campaign activity");expect(html).not.toContain("Reporting unavailable");
});
it.each(["google_analytics","meta_ads"])("verifies the %s card only with matching fresh successful evidence",async(platform)=>{
 const name=platform==="meta_ads"?"Meta Ads":"Google Analytics",env=platform==="meta_ads"?"META_AD_ACCOUNT_ID":"GOOGLE_ANALYTICS_PROPERTY_ID",field=platform==="meta_ads"?"account_id":"property_id";
 vi.stubEnv(env,platform==="meta_ads"?"act_123":"123");
 vi.stubEnv("GOOGLE_MARKETING_REFRESH_TOKEN","qa-secret-do-not-render");vi.stubEnv("META_MARKETING_ACCESS_TOKEN","qa-secret-do-not-render");
 try{for(const mode of ["fresh","stale","wrong_account","provider_error","query_error","missing"]){
  const row={fetched_at:new Date(Date.now()-(mode==="stale"?72*3600000:0)).toISOString(),error:mode==="provider_error"?"private provider detail":null,metrics:{[field]:mode==="wrong_account"?"999":"123"}};
  const db=officeDb({tables:{marketing_performance_snapshots:({calls})=>calls.some(c=>c.method==="eq"&&c.args[1]===platform)?{data:mode==="missing"?null:row,error:mode==="query_error"?{message:"private query detail"}:null}:{data:null,error:null}},rpc:{get_live_sales_totals:{data:{},error:null}}});getOfficeDb.mockResolvedValue({db});
  const html=renderToStaticMarkup(await Dashboard(params)),card=html.split(name+'</p>')[1]?.split('</div>')[0]||'';
  if(mode==="fresh")expect(card).toContain("Read-only verified");else expect(card).not.toContain("Read-only verified");
  expect(html).not.toContain("qa-secret-do-not-render");expect(html).not.toContain("private provider detail");expect(html).not.toContain("private query detail");
 }}finally{vi.unstubAllEnvs();}
});

/** @param {Parameters<typeof createSupabaseAdminMock>[0]} options */
function officeDb(options={}) { const {rpc={},...rest}=options; return createSupabaseAdminMock({...rest,rpc:{get_lead_source_roi:{data:emptyRoi,error:null},...rpc}}); }

it("distinguishes manual USD costs from provider spending and avoids unproven stop promises",async()=>{expect(renderToStaticMarkup(await Roi(params))).toContain("Zero recorded cost does not establish zero provider spending");const html=renderToStaticMarkup(await Dashboard(params));expect(html).toContain("Live automatic stop and recovery are not yet certified");expect(html).not.toContain("receives an automatic end-of-day stop");});

function researchWorkDb(failedTable=null) {
 return officeDb({tables:{
  tasks:{data:[{id:"review-1",prospect_id:"research-1",title:"Review individually enriched research contact",status:"open",source:"manual_apollo_enrichment",assigned_to:"michael",due_at:null,updated_at:"2026-12-11T14:19:03.036020+00:00"}],error:null},
  prospects:{data:[{id:"research-1",full_name:"Ashley QA",score:60,status:"qualified"}],error:null},
  production_record_classification_status:{data:[{record_type:"task",record_id:"review-1",classification:"research_seed"},{record_type:"prospect",record_id:"research-1",classification:"research_seed"}],error:null},
  latest_production_record_classifications:{data:[],error:null},
  ...(failedTable?{[failedTable]:{data:null,error:{message:"Private research failure"}}}:{}),
 },rpc:{get_daily_action_queue:{data:[{kind:"task",id:"production-task",title:"Production follow-up"}],error:null}}});
}
it("shows saved research reviews separately without adding them to customer actions or sales KPIs",async()=>{
 getOfficeDb.mockResolvedValue({db:researchWorkDb()});const html=renderToStaticMarkup(await WorkPage(params));
 const research=html.split('<h3>Research reviews</h3>')[1]?.split('</section>')[0]||'';
 const production=html.split('<h3>Daily action queue</h3>')[1]?.split('</section>')[0]||'';
 expect(research).toContain("Ashley QA");expect(research).toContain("Fit score: 60");expect(research).toContain('/office/prospects/research-1');expect(research).toContain("Review individually enriched research contact");
 expect(research).toContain("not approved for outreach");expect(production).toContain("Production follow-up");expect(production).not.toContain("Ashley QA");expect(html).toContain("Hot replies: 0");
});
it.each(["tasks","production_record_classification_status","latest_production_record_classifications","prospects"])("shows a research error rather than an empty section when %s fails, preserving customer work",async table=>{
 getOfficeDb.mockResolvedValue({db:researchWorkDb(table)});const html=renderToStaticMarkup(await WorkPage(params));
 expect(html).toContain("Research reviews could not be loaded");expect(html).toContain("Production follow-up");expect(html).not.toContain("Private research failure");expect(html).not.toContain("No open research reviews");
});
it("distinguishes a genuine empty research review list from a failed load",async()=>{const html=renderToStaticMarkup(await WorkPage(params));expect(html).toContain("No open research reviews");expect(html).not.toContain("Research reviews could not be loaded");});
it("checks Office access before any research lookup",async()=>{getOfficeDb.mockRejectedValueOnce(Error("Office access denied"));await expect(WorkPage(params)).rejects.toThrow("Office access denied");});
it("requires owner review confirmation and binds completion to the displayed task version",async()=>{
 getOfficeDb.mockResolvedValue({db:researchWorkDb()});const html=renderToStaticMarkup(await WorkPage(params));
 expect(html).toContain("Mark review complete");expect(html).toContain('name="task_id" value="review-1"');expect(html).toContain('name="expected_updated_at" value="2026-12-11T14:19:03.036020+00:00"');expect(html).toMatch(/type="checkbox"[^>]*required=""[^>]*name="reviewed"/);expect(html).toContain("I have reviewed this contact. Completing this task does not approve outreach.");
});
it.each([
 ["research_review_completed","Research review completed. No outreach has been approved."],
 ["research_review_already_completed","This research review was already completed. No changes were made."],
])("explains completion outcome %s without implying outreach approval",async(success,message)=>{
 const html=renderToStaticMarkup(await WorkPage({searchParams:Promise.resolve({success})}));expect(html).toContain(message);expect(html).not.toContain('>Saved.</p>');
});

it('requires an explicit exact cost page and explains replacement scope',async()=>{
 const html=renderToStaticMarkup(await Roi(params));
 const field=html.match(/<input[^>]*name="landing_page"[^>]*>/)?.[0];
 expect(field).toBeDefined();expect(field).toContain('required');expect(field).toContain('list="cost-landing-pages"');expect(field).not.toContain('value="all"');
 expect(html).toContain('Campaign-wide costs need a reviewed allocation');expect(html).toContain('source, medium, campaign and exact page');
});
it('explains invalid landing-page saves instead of displaying a generic success',async()=>{
 const html=renderToStaticMarkup(await Roi({searchParams:Promise.resolve({error:'invalid_landing_page'})}));
 expect(html).toContain('role="alert"');expect(html).toContain('Enter an exact landing-page path');expect(html).not.toContain('Advertising cost saved');
});
it('offers only exact paths from healthy report rows without suggesting the old all default',async()=>{
 const summary={visitors:1,leads:1,qualified_leads:0,discovery_calls:0,proposals_sent:0,deposits:0,revenue:0,spend_cents:0};
 const db=officeDb({rpc:{get_lead_source_roi:{data:{summary,campaigns:[{landing_page:'/game-show'},{landing_page:'/game-show'},{landing_page:'all'},{landing_page:'https://example.invalid/a'},{landing_page:'/Case-Sensitive/'}]},error:null}}});
 getOfficeDb.mockResolvedValue({db});const html=renderToStaticMarkup(await Roi(params));
 const options=html.match(/<datalist id="cost-landing-pages">(.*?)<\/datalist>/)?.[1];
 expect(options).toContain('value="/game-show"');expect(options).toContain('value="/Case-Sensitive/"');expect(options.match(/value="\/game-show"/g)).toHaveLength(1);expect(options).not.toContain('value="all"');expect(options).not.toContain('example.invalid');
});


it('labels read-time tracking matching only when the report confirms the policy version',async()=>{
 const summary={visitors:1,leads:1,qualified_leads:0,discovery_calls:0,proposals_sent:0,deposits:0,revenue:0,spend_cents:0};
 for(const policy of [undefined,{version:'tracking_only_v1'},{version:'unknown'}]){
  const db=officeDb({rpc:{get_lead_source_roi:{data:{summary,campaigns:[],landing_page_matching:policy},error:null}}});getOfficeDb.mockResolvedValue({db});
  const html=renderToStaticMarkup(await Roi(params));
  expect(html.includes('Historical tracking tags are ignored')).toBe(policy?.version==='tracking_only_v1');
  if(policy?.version==='tracking_only_v1'){expect(html).toContain('Original records and recorded cost keys are unchanged');expect(html).toContain('other query parameters remain separate');}
 }
});

it("reports the classified total independently of the rendered task sample",async()=>{
 const db=officeDb({tables:{eddy_sales_tasks:{data:[{id:"one",title:"Review one",source:"inbound_reply"}],count:41,error:null}},
   rpc:{get_live_sales_totals:{data:{people_30d:2,leads_30d:3,deposits_30d:1,revenue_30d:25},error:null}}});
 getOfficeDb.mockResolvedValue({db});
 const html=renderToStaticMarkup(await Dashboard(params));
 const text=html.replace(/<[^>]+>/g," ").replace(/\s+/g," ");
 expect(text).toContain("Open tasks 41");
 expect(text).toContain("People · 30d 2");
 expect(text).toContain("Forms · 30d 3");
 expect(text).toContain("Revenue · 30d 25");
});

it("uses the owner's sales snapshot instead of an all-clear based on only three queues", async () => {
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED","true");
  vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID","pilot");
  try {
    const tables=new Proxy({}, {get:(_,name)=>({data:name==="system_config"?{}:[],error:null})});
    const db=officeDb({tables,rpc:{get_daily_action_queue:{data:[],error:null},
      get_eddy_morning_sales_brief:{data:{version:1,asOf:"2026-12-31T15:00:00Z",mailboxCurrent:true,
        sections:{research:{total:1,cards:[{name:"Synthetic prospect",reason:"research",communication:"hold"}]}}},error:null}}});
    getOfficeDb.mockResolvedValue({db,user:{id:"pilot"}});
    const html=renderToStaticMarkup(await WorkPage(params));
    expect(html).toContain("Synthetic prospect");
    expect(html).toContain("Daily action queue");
    expect(html).not.toContain("You are caught up");
  } finally { vi.unstubAllEnvs(); }
});
