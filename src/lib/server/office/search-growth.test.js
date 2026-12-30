// @vitest-environment node
import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { EVENTS_ORIGIN } from "@/lib/events-seo";
import { searchKnownPaths, priorityPages } from "./search-pages";
import { inspectPage, monitorSearch, monitorSummary, pageSignals, sourceCopy } from "./search-monitor";
import { rankKeywords, discoverKeywords } from "./search-keywords";
import { searchSuggestions, syncSearchConsole } from "./search-console";
import { weeklySearchDraft, generateSearchDraft, reviewSearchDraft, validateCopy, writeCopy, searchOwner } from "./search-drafts";

vi.mock("server-only", () => ({}));
const site = "sc-domain:teamtastic.events";
const now = new Date("2026-12-30T12:00:00Z");
const json = data => Response.json(data);
const url = "/blog/virtual-icebreaker-games";
const actor = "owner@example.com";
const good = {title:"Team activities",description:"Plan a meeting",body:"One two three four five six seven. ".repeat(65)+"[Game Show](/game-show)"};
const brief = {status:"approved",kind:"article",target_path:"/blog/test",query:"team games",decided_by:actor};
const reply = () => json({content:[{type:"tool_use",name:"draft_copy",input:good}]});
const env = {NODE_ENV:/** @type {const} */ ("test"),GOOGLE_MARKETING_CLIENT_ID:"id",GOOGLE_MARKETING_CLIENT_SECRET:"secret", GOOGLE_MARKETING_REFRESH_TOKEN:"token", GOOGLE_SEARCH_CONSOLE_SITE_URL:site};
const ok = data => ({data,error:null});

describe("Public website monitoring", () => {
  it("uses the sitemap and finds noindex, stale canonical, malformed markup and missing conversion fields", async () => {
    expect(searchKnownPaths).toEqual(expect.arrayContaining(priorityPages));
    expect(searchKnownPaths).not.toContain("/virtual-family-game-show");
    const page = pageSignals("/game-show",'<h1>Hello</h1><script type="application/ld+json">{</script>',"noindex");
    expect(page.issues).toEqual(expect.arrayContaining(["Invalid JSON-LD","Indexing blocked by page directive","Check canonical URL","Check inquiry form fields"]));
    const fetcher = vi.fn();
    await expect(sourceCopy("//example.com",fetcher)).rejects.toThrow("invalid_path");
    await expect(sourceCopy("/office",fetcher)).rejects.toThrow("invalid_path");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("accepts an equivalent homepage origin but still catches a bad canonical",()=>{
    const signals=(href)=>pageSignals("/",'<link rel="canonical" href="'+href+'">').issues;
    expect(signals(EVENTS_ORIGIN)).not.toContain("Check canonical URL");
    expect(signals(EVENTS_ORIGIN+"/")).not.toContain("Check canonical URL");
    expect(signals(EVENTS_ORIGIN+"/games")).toContain("Check canonical URL");
  });
  it.each([["PASS","Indexed","indexed"],["NEUTRAL","Discovered - currently not indexed","discovered"],
    ["NEUTRAL","Crawled - currently not indexed","crawled"],["FAIL","Blocked","excluded"],["VERDICT_UNSPECIFIED","","unknown"]])("maps %s %s",async(verdict,coverageState,state)=>{
    const result = await inspectPage(url,site,{},async()=>json({inspectionResult:{indexStatusResult:{verdict,coverageState}}}),AbortSignal.timeout(1000));
    expect(result.state).toBe(state);
  });
  it("isolates Google credentials, rotates older URLs, keeps partial failures unknown and identifies duplicate titles", async () => {
    const inspected = [], publicRequests = [];
    const fetchImpl = async (address, init) => {
      if (address.startsWith(EVENTS_ORIGIN)) {
        expect(init.headers).toBeUndefined();
        expect(init.redirect).toBe("manual");
        publicRequests.push(address);
        if (address.endsWith("sitemap.xml")) return new Response(searchKnownPaths.map(p=>"<loc>"+EVENTS_ORIGIN+p+"</loc>").join(""));
        if (address.endsWith("robots.txt")) return new Response("Sitemap: "+EVENTS_ORIGIN+"/sitemap.xml");
        return new Response('<title>Same title</title><h1>OK</h1>');
      }
      expect(init.headers.Authorization).toBe("Bearer token");
      inspected.push(JSON.parse(init.body).inspectionUrl);
      return new Response(null,{status:429});
    };
    const first = await monitorSearch({site,headers:{Authorization:"Bearer token"},now,fetchImpl});
    expect(publicRequests).toHaveLength(searchKnownPaths.length+2);
    expect(inspected).toHaveLength(priorityPages.length+20);
    expect(first.rows[0].issues.join()).toContain("Duplicate title");
    expect(monitorSummary(first).unknown).toBe(searchKnownPaths.length);
    const last = inspected.splice(0);
    await monitorSearch({site,headers:{Authorization:"Bearer token"},now,fetchImpl,previous:first.rows});
    expect(inspected.filter(path=>last.includes(path))).toHaveLength(priorityPages.length);
    expect(inspected).toContain(EVENTS_ORIGIN+"/game-show");
  });
  it("leaves scheduled checks off when reporting is paused",async()=>{
    const fetchImpl = vi.fn();
    const db = createSupabaseAdminMock({tables:{system_config:ok({master_enabled:false})}});
    expect(await syncSearchConsole(db,{fetchImpl})).toEqual({ok:true,skipped:true});
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("Search opportunities",()=>{
  it("keeps upstream exceptions out of the report and audit log",async()=>{
    const db=createSupabaseAdminMock({tables:{system_config:ok({master_enabled:true,marketing_reporting_sync_enabled:true})}});
    const fetchImpl=async()=>{throw Error("sensitive diagnostic");};
    const result=await syncSearchConsole(db,{env,now,fetchImpl});
    expect(result.reason).toBe("search_sync_failed");
    expect(db.from.mock.results.at(-1).value.insert).toHaveBeenCalledWith(expect.objectContaining({error:"search_sync_failed"}));
  });
  it("ranks small buying signals above high traffic, groups related queries and excludes brand variants",()=>{
    const rows = [
      {query:"quick virtual ice breakers",impressions:500,page:url,position:18,clicks:1},
      {query:"fun virtual icebreakers",impressions:20,page:url,position:22,clicks:0},
      {query:"team tastic",impressions:40,page:"/",position:1,clicks:0},
      {query:"hire a virtual game show host",impressions:2,page:"/",position:20,clicks:0},
    ];
    expect(rankKeywords(rows)).toHaveLength(3);
    const suggestions = searchSuggestions({top_queries:rows},searchKnownPaths);
    expect(suggestions.map(r=>r.target_path)).toEqual(["/game-show",url]);
  });
  it("only requests read-only ideas when configured and never makes up volume",async()=>{
    const pair = generateKeyPairSync("ed25519");
    const secret = pair.privateKey.export({type:"pkcs8",format:"der"}).toString("base64");
    const fetchImpl=vi.fn(async (url,init)=>{
      expect(url).toBe("https://example.supabase.co/functions/v1/seo-keyword-ideas");
      expect(init.body).toBeUndefined();
      expect(init.redirect).toBe("error");
      expect(init.headers.apikey).toBe("public");
      expect(init.headers.Authorization).toBeUndefined();
      expect(JSON.stringify(init)).not.toContain(secret);
      expect(verify(null,Buffer.from("seo-keyword-ideas:v1:"+init.headers["x-eddy-time"]),pair.publicKey,
        Buffer.from(init.headers["x-eddy-signature"],"base64"))).toBe(true);
      return json({status:"ready",results:[{text:"hire a trivia host"}]});
    });
    expect((await discoverKeywords(env,fetchImpl)).status).toBe("off");
    const settings={...env,EDDY_KEYWORD_PLANNER_ENABLED:"true",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",
      NEXT_PUBLIC_SUPABASE_URL:"https://example.supabase.co"};
    expect((await discoverKeywords(settings,fetchImpl)).status).toBe("configuration missing");
    expect(fetchImpl).not.toHaveBeenCalled();
    const result=await discoverKeywords({...settings,EDDY_KEYWORD_SIGNING_KEY:secret},fetchImpl);
    expect(result.ideas[0]).toMatchObject({intent:"Buying",searches:null});
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("Private writing and approval",()=>{
  const makeDb = (previous=null, suggestion=brief) => createSupabaseAdminMock({tables:{
    system_config:ok({master_enabled:true,marketing_reporting_sync_enabled:true}),search_content_suggestions:ok(suggestion),social_voice_entries:ok([]),
    search_blog_drafts:({calls})=>ok(calls[0].method==="select" ? previous : {revision:calls[0].args[0].revision,write_attempts:1}),
  }});
  it("fails closed on ambiguous ownership",()=>{
    expect(searchOwner({email:actor},{NODE_ENV:"test", OFFICE_ALLOWED_EMAIL:actor})).toBe(false);
    expect(searchOwner({email:actor},{NODE_ENV:"test", OFFICE_ALLOWED_EMAILS:actor+",other@example.com"})).toBe(false);
    expect(searchOwner({email:actor},{NODE_ENV:"test", EDDY_SEO_OWNER_EMAIL:actor})).toBe(true);
  });
  it("reserves once, drafts without publishing, and saves only review status",async()=>{
    const db=makeDb(), fetchImpl=vi.fn(async()=>reply());
    expect(await generateSearchDraft(db,"id",actor,{credential:"private",fetchImpl})).toBe("written");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(expect.any(String),expect.objectContaining({
      body:expect.stringContaining("Company trivia requires a separate custom event"),
    }));
    expect(db.from.mock.calls.map(([table])=>table)).not.toContain("posts");
    expect(db.from.mock.results.at(-1).value.update).toHaveBeenCalledWith(expect.objectContaining({status:"review",...good}));
  });
  it("prioritizes approved blog briefs when enabled, at most once per UTC week", async()=>{
    const db=makeDb();
    const settings={...process.env,EDDY_SEO_OWNER_EMAIL:actor,EDDY_SEO_WEEKLY_DRAFTS:"false",AI_GATEWAY_API_KEY:"test"};
    const fetchImpl = vi.fn(async()=>reply());
    expect(await weeklySearchDraft(db,{env:settings,now,fetchImpl})).toBe("off");
    expect(db.from).not.toHaveBeenCalled();
    settings.EDDY_SEO_WEEKLY_DRAFTS="true";
    const next = db.from("search_content_suggestions");
    next.like=vi.fn(()=>next);
    next.maybeSingle=vi.fn(async()=>ok({id:"one"}));
    const existing = db.from("search_blog_drafts");
    const config = db.from("system_config");
    db.from.mockReturnValueOnce(existing).mockReturnValueOnce(config).mockReturnValueOnce(next);
    expect(await weeklySearchDraft(db,{env:settings,now,fetchImpl})).toBe("written");
    expect(next.eq).toHaveBeenCalledWith("status","approved");
    expect(next.eq).toHaveBeenCalledWith("decided_by",actor);
    expect(next.like).toHaveBeenCalledWith("target_path","/blog/%");
    expect(existing.eq).toHaveBeenCalledWith("scheduled_week","2026-12-28");
    expect(db.from.mock.results.find(r=>r.value.insert.mock.calls.length).value.insert).toHaveBeenCalledWith(expect.objectContaining({scheduled_week:"2026-12-28"}));
    expect(await weeklySearchDraft(makeDb({suggestion_id:"one"}),{env:settings,now,fetchImpl})).toBe("already_scheduled");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("allows a weekly private article without inventing owner approval and skips rejections",async()=>{
    const suggestion={...brief,decided_by:null,status:"proposed",evidence:{source:"google_search_console"}};
    const fetchImpl=vi.fn(async()=>reply());
    const options={credential:"test",week:"2026-12-28",fetchImpl};
    const db=makeDb(null,suggestion);
    expect(await generateSearchDraft(db,"id",actor,options)).toBe("written");
    expect(db.from.mock.results.find(r=>r.value.insert.mock.calls.length).value.insert).toHaveBeenCalledWith(expect.objectContaining({requested_by:"eddy-weekly"}));
    for(const status of ["proposed","rejected"]) {
      const copy=makeDb(null,{...suggestion,status});
      expect(await generateSearchDraft(copy,"id",actor,{...options,week:status==="rejected"?options.week:null})).toBe("brief_unavailable");
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it.each([["PSE01","daily_limit"],["PSE04","weekly_limit"],["PSE03","paused"],["42703","storage_unavailable"],["23505","conflict"]])("refuses spending when the claim returns %s",async(code,reason)=>{
    const db=makeDb();
    const claim=db.from("search_blog_drafts");
    claim.maybeSingle=vi.fn(async()=>({data:null,error:{code}}));
    const chain=["search_content_suggestions","search_blog_drafts","system_config"].map(table=>db.from(table));
    for (const result of chain) db.from.mockReturnValueOnce(result);
    db.from.mockReturnValueOnce(claim);
    const fetchImpl=vi.fn();
    expect(await generateSearchDraft(db,"id",actor,{credential:"test",fetchImpl})).toBe(reason);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("disables manual spending when reporting is paused",async()=>{
    const db=makeDb();
    const config=db.from("system_config");
    config.single=vi.fn(async()=>ok({master_enabled:true,marketing_reporting_sync_enabled:false}));
    const suggestion=db.from("search_content_suggestions"),prior=db.from("search_blog_drafts");
    db.from.mockReturnValueOnce(suggestion).mockReturnValueOnce(prior).mockReturnValueOnce(config);
    const fetchImpl=vi.fn();
    expect(await generateSearchDraft(db,"id",actor,{credential:"test",fetchImpl})).toBe("paused");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("blocks duplicate writing, missing approval and non-owner requests",async()=>{
    const fetchImpl=vi.fn();
    for (const db of [makeDb({status:"review"}),makeDb({status:"approved"}),makeDb(null,null),makeDb(null,{...brief,decided_by:"other"})]) {
      await generateSearchDraft(db,"id",actor,{credential:"test",fetchImpl});
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("rejects missing, truncated, short and unsafe output without exposing credentials",async()=>{
    for (const body of ["short", good.body + "<script>", good.body + "[x](/office)", good.body+"https://other.example"]) {
      expect(()=>validateCopy({...good,body})).toThrow("invalid_copy");
    }
    await expect(writeCopy({brief,voice:{},source:"",credential:"secret",fetchImpl:async()=>json({stop_reason:"max_tokens"})})).rejects.toThrow("incomplete_copy");
    const db=makeDb();
    expect(await generateSearchDraft(db,"id",actor,{credential:"test",fetchImpl:async()=>new Response(null,{status:503})})).toBe("write_failed");
    expect(db.from.mock.results.at(-1).value.update).toHaveBeenCalledWith(expect.objectContaining({status:"failed"}));
  });
  it("saves owner edits with revision and status guards",async()=>{
    const db = makeDb();
    const form=new FormData();
    for(const [k,v] of Object.entries({...good,decision:"approved",id:"id",revision:"old"})) form.set(k,v);
    expect(await reviewSearchDraft(db,actor,form)).toBe("approved");
    const update=db.from.mock.results[0].value;
    expect(update.eq).toHaveBeenCalledWith("revision","old");
    expect(update.eq).toHaveBeenCalledWith("status","review");
    expect(update.update).toHaveBeenCalledWith(expect.objectContaining({...good,status:"approved",decided_by:actor}));
    expect(await reviewSearchDraft(createSupabaseAdminMock(),actor,form)).toBe("conflict");
  });
});
