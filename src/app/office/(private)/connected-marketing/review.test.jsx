// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { loadArticlePreviews } from "@/lib/server/office/article-previews";
import { loadConversionReview } from "@/lib/server/office/conversion-review";
import { ArticleReview, ConversionReview } from "./review";

vi.mock("server-only", () => ({}));
const now = "2027-01-01T15:00:00Z";
const path = "/blog/virtual-icebreaker-games";
const owner = { id:"office", email:"editor@example.invalid" };
const draft = {
  title:"Planning team activities", description:"What to check when choosing a remote event.",
  body:"A helpful example for an organizer choosing a remote event and preparing an agenda. ".repeat(4).trim(),
  status:"approved",decided_at:"2026-12-30T16:00:00Z",decided_by:owner.email,
  revision:"11111111-2222-3333-4444-555555555555",
  search_content_suggestions:{target_path:path,status:"proposed"},
};
const html = '<title>Event planning</title><meta name="description" content="' + draft.description +
  '"><link rel="canonical" href="https://www.teamtastic.events'+path+'"><article><h1>'+draft.title+
  '</h1><p>'+draft.body+'</p></article>';
const page = {first_day:"2026-12-02",path,impressions:210,clicks:1,position:12.88,
  visits:100,actions:1,attempts:10,completions:4,inquiries:0,scored:0,booked:0,paid:0};
function snapshot() {
  return {version:1,asOf:now,sourceAt:now,first:page.first_day,prior:true,rows:[
    {...page,internal:"never expose"}, {...page,first_day:"2026-11-04",inquiries:3,scored:2,booked:1,paid:1},
  ]};
}
const db = {rpc:vi.fn(),from:vi.fn()};
const ctx = {user:owner,db};
function articles(data) {
  const chain={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),like:vi.fn().mockReturnThis(),
    order:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data})};
  db.from.mockReturnValue(chain);
  return chain;
}
beforeEach(()=>{
  vi.spyOn(Date,"now").mockReturnValue(Date.parse(now));
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(html)));
  for(const name of ["EDDY_MARKETING_ENABLED","EDDY_MARKETING_ARTICLES_ENABLED","EDDY_MARKETING_CONVERSION_ENABLED"]) vi.stubEnv(name,"true");
  vi.stubEnv("EDDY_SEO_OWNER_EMAIL",owner.email);
  vi.stubEnv("EDDY_MARKETING_OWNER_ID",owner.id);
  articles([draft]);
  db.rpc.mockResolvedValue({data:snapshot()});
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("requires independent switches and matching owners before reading",async()=>{
  for(const user of [null,{...owner,id:"other"},{...owner,is_anonymous:true}]) {
    expect(await loadArticlePreviews({db,user})).toBeNull();
    expect(await loadConversionReview({db,user})).toBeNull();
  }
  expect(await loadArticlePreviews({...ctx,user:{...owner,email:"other@example.invalid"}})).toBeNull();
  vi.stubEnv("EDDY_MARKETING_ARTICLES_ENABLED",undefined);
  vi.stubEnv("EDDY_MARKETING_CONVERSION_ENABLED",undefined);
  expect(await loadArticlePreviews(ctx)).toBeNull();
  expect(await loadConversionReview(ctx)).toBeNull();
  expect(db.rpc).not.toHaveBeenCalled();
  expect(db.from).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it("binds three local previews to approved copy and channel-specific tracked URLs",async()=>{
  const chain=articles([draft]);
  const source=await loadArticlePreviews(ctx);
  expect(db.from).toHaveBeenCalledExactlyOnceWith("search_blog_drafts");
  expect(chain.eq).toHaveBeenCalledWith("status","approved");
  expect(chain.limit).toHaveBeenCalledWith(5);
  expect(fetch).toHaveBeenCalledExactlyOnceWith("https://www.teamtastic.events"+path,
    expect.objectContaining({cache:"no-store",redirect:"manual"}));
  const article=source.articles[0];
  expect(article.channels.map(c=>c.label)).toEqual(["LinkedIn","Newsletter","Partner"]);
  for(const channel of article.channels) {
    const url=new URL(channel.url);
    expect(url.pathname).toBe(path);
    expect(url.searchParams.get("utm_source")).toBe(channel.label.toLowerCase());
    expect(url.searchParams.get("utm_medium")).toBe("organic_distribution");
    expect(url.searchParams.get("utm_content")).toContain(article.version);
  }
  const markup=renderToStaticMarkup(<ArticleReview source={source}/>);
  expect(markup.match(/<textarea/g)).toHaveLength(3);
  expect(markup).not.toMatch(/<a |<form|<button|<script|11111111-|editor@|A helpful example/);
  articles([{...draft,revision:"aaaaaaaa-2222-3333-4444-555555555555"}]);
  expect((await loadArticlePreviews(ctx)).articles[0].version).not.toBe(article.version);
  expect(db.rpc).not.toHaveBeenCalled();
});
it.each([{status:"rejected"},{status:"review"},{decided_by:"other@example.invalid"},
  {revision:"bad"},{decided_at:"2027-02-01T00:00:00Z"},
  {search_content_suggestions:{target_path:path,status:"rejected"}},
  {search_content_suggestions:{target_path:"/blog/private-test",status:"approved"}},
  {search_content_suggestions:{target_path:"https://example.invalid/",status:"approved"}},
])("withholds invalid approvals and targets before any HTTP read %#",async change=>{
  articles([{...draft,...change}]);
  expect(await loadArticlePreviews(ctx)).toEqual({ready:true,articles:[],held:1});
  expect(fetch).not.toHaveBeenCalled();
});
it.each([html.replace(draft.body,"Other article"),html.replace(draft.title,"Other title"),
  html.replace(draft.description,"Other description"),html.replace(path,"/pricing"),
  html.replace("<article>","<article hidden>"),html+'<meta name="robots" content="noindex">',null,
])("holds mismatched, blocked and redirected publications %#",async content=>{
  const reader=vi.fn(async()=>new Response(content,{status:content ? 200 : 307}));
  expect(await loadArticlePreviews(ctx,reader)).toEqual({ready:true,articles:[],held:1});
});
it("never falls back to an older revision for the same page",async()=>{
  articles([{...draft,body:draft.body+" Changed."},draft]);
  expect(await loadArticlePreviews(ctx)).toEqual({ready:true,articles:[],held:2});
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("compares Pacific windows with exact denominators and no sales mutations",async()=>{
  const review=await loadConversionReview(ctx);
  expect(db.rpc).toHaveBeenCalledExactlyOnceWith("get_eddy_conversion_review",{},{get:true});
  expect(review).toMatchObject({first:"2026-12-02",last:"2026-12-29",prior:["2026-11-04","2026-12-01"]});
  expect(review.pages[0].prompts).toHaveLength(4);
  expect(review.pages[0].before.paid).toBe(1);
  const markup=renderToStaticMarkup(<ConversionReview review={review}/>);
  expect(markup).toContain("4 / 10 · 40.0%");
  expect(markup).toContain("1 / 210 · 0.5%");
  expect(markup).not.toMatch(/never expose|<form|<a |<button/);
  expect(fetch).not.toHaveBeenCalled();
});
it("distinguishes absent search and prior data, omits non-public pages and limits small samples",async()=>{
  const data=snapshot();
  data.prior=false;
  data.rows=[{...page,path:"/private-test"}, {...page,clicks:null,impressions:null,position:null,visits:9,attempts:8}];
  db.rpc.mockResolvedValueOnce({data});
  const result=await loadConversionReview(ctx);
  expect(result).toMatchObject({ready:true,prior:null,omitted:1,pages:[{facts:{search:null},before:null,prompts:[]}]});
  expect(JSON.stringify(result)).not.toContain("private-test");
});
it.each([d=>d.rows.push(d.rows[0]),d=>{d.sourceAt="2026-12-01T00:00:00Z";},
  d=>{d.rows[1].first_day="2026-11-05";},d=>{d.rows[0].booked=2;},d=>{d.rows[0].completions=11;},
  d=>{d.asOf="2026-12-31T00:00:00Z";},d=>{d.rows[0].clicks=211;},d=>{d.rows[0].actions=-1;},
])("shows unavailable when dates or totals conflict %#",async change=>{
  const data=snapshot();change(data);db.rpc.mockResolvedValueOnce({data});
  expect(await loadConversionReview(ctx)).toEqual({ready:false});
});
it("isolates errors without leaking responses or hiding working panels",async()=>{
  db.rpc.mockRejectedValueOnce(Error("private"));
  expect(await loadConversionReview(ctx)).toEqual({ready:false});
  expect((await loadArticlePreviews(ctx)).articles).toHaveLength(1);
  db.from.mockImplementationOnce(()=>{throw Error("private");});
  expect(await loadArticlePreviews(ctx)).toEqual({ready:false});
});
