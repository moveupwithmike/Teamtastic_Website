// @vitest-environment node
import {afterEach, describe, it, expect, vi} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {createSupabaseAdminMock} from "@/test/supabase-admin-mock";
import SearchPage from "./page";
import {prepareWeeklyBlog, addBlogTopic, decideSearchDraft, writeSearchDraft} from "./draft-actions";
import {reviewSearchSuggestion} from "./actions";

const owner = "owner@example.com";
const user = vi.hoisted(()=>vi.fn());
const admin = vi.hoisted(()=>vi.fn());
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/office-auth",()=>({requireOfficeUser:user}));
vi.mock("@/lib/server/supabase-admin",()=>({getSupabaseAdmin:admin}));
vi.mock("next/navigation",()=>({redirect:path=>{throw Error(path);}}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
afterEach(()=>vi.unstubAllEnvs());

function screen(email, status="approved", planner=null) {
  vi.stubEnv("EDDY_SEO_OWNER_EMAIL",owner);
  user.mockResolvedValue({email});
  const ok = data=>({data,error:null});
  const db = createSupabaseAdminMock({tables:{
    marketing_performance_snapshots:ok([{fetched_at:new Date().toISOString(),metrics:{planner,seo:{
      rows:[{path:"/game-show",issues:[],index:{state:"discovered",reason:"Awaiting crawl"}}],issues:[],checked:1,inspected:1},
      top_queries:[{query:"hire a game show host",page:"/game-show",impressions:3,clicks:0,position:5}]}}]),
    search_content_suggestions:ok([{id:"one",target_path:"/blog/guide",kind:"article",title:"Guide",brief:"Brief",status,evidence:{source:"owner_topic"}}]),
    search_blog_drafts:ok([{suggestion_id:"one",revision:"version-1",status:"review",body:"Private article body",description:"Description",title:"Draft title"}]),
  }});
  admin.mockReturnValue(db);
  return db;
}
describe("SEO & Organic Growth",()=>{
  it("renders evidence and the two separate approval steps without publishing",async()=>{
    screen(owner);
    const html=renderToStaticMarkup(await SearchPage({searchParams:{}}));
    for(const word of ["Awaiting crawl","hire a game show host","Private article body","version-1","Approve copy","Reject copy","Save edits"]) expect(html).toContain(word);
    expect(html).not.toContain(">Publish");
  });
  it("shows scheduled drafts for review without requiring a retrospective brief decision",async()=>{
    screen(owner,"proposed");
    vi.stubEnv("EDDY_SEO_WEEKLY_DRAFTS","true");
    const html=renderToStaticMarkup(await SearchPage({searchParams:{}}));
    expect(html).toContain("Prepare this week’s blog");
    expect(html).toContain("Approve copy");
    expect(html).not.toContain("Approve content brief");
  });
  it("distinguishes a Google approval block from observed queries and volume",async()=>{
    screen(owner,"proposed",{status:"HTTP 403 · DEVELOPER_TOKEN_NOT_APPROVED",ideas:[]});
    const html=renderToStaticMarkup(await SearchPage({searchParams:{}}));
    expect(html).toContain("request Basic access");
    expect(html).toContain("hire a game show host");
    expect(html).toContain("no verified search volume");
    expect(html).not.toContain("Estimated monthly searches");
  });
  it("keeps a current draft reviewable after its brief ages out of the suggestions window",async()=>{
    const db=screen(owner);
    const normal=db.from.getMockImplementation();
    db.from.mockImplementation(table=>{
      if(table!=="search_blog_drafts") return normal(table);
      return createSupabaseAdminMock({tables:{search_blog_drafts:{error:null,data:[{
        suggestion_id:"old",revision:"current",status:"review",body:"Older topic draft",title:"Older",description:"Description",
        suggestion:{id:"old",target_path:"/blog/older",kind:"article",title:"Older",brief:"Brief",status:"approved",evidence:{source:"owner_topic"}},
      }]}}}).from(table);
    });
    const html=renderToStaticMarkup(await SearchPage({searchParams:{}}));
    expect(html).toContain("Older topic draft");
    expect(html).toContain("#work-old");
  });
  it("does not load drafts or offer decisions to other Office users",async()=>{
    const db=screen("staff@example.com");
    const html=renderToStaticMarkup(await SearchPage({searchParams:{}}));
    expect(html).not.toContain("Private article body");
    expect(db.from).not.toHaveBeenCalledWith("search_blog_drafts");
    admin.mockClear();
    for (const action of [prepareWeeklyBlog,reviewSearchSuggestion,writeSearchDraft,decideSearchDraft,addBlogTopic]) {
      await expect(action(new FormData())).rejects.toThrow("error=owner");
    }
    expect(admin).not.toHaveBeenCalled();
  });
});
