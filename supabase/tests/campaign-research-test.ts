import { campaignOutreachCopy, campaignResearchEnabled, campaignSearchParameters, campaignExcludesDomain, type Campaign } from "../functions/_shared/campaign.ts";
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
const campaign: Campaign = { id: "c1", approved_at: "2026-11-21", research_status: "researching", candidate_limit: 30,
  targeting: { titles: ["human resources", "executive assistant"], seniorities: ["manager"], locations: ["United States"], employee_min: 25, employee_max: 250 } };
Deno.test("campaign research cannot start without owner approval and the exact active campaign", () => {
  const config = { master_enabled: true, active_sales_campaign_id: "c1" };
  assert(campaignResearchEnabled(config, campaign), "approved active campaign should run");
  assert(!campaignResearchEnabled(config, { ...campaign, approved_at: null }), "unreviewed campaign must not run");
  assert(!campaignResearchEnabled(config, { ...campaign, research_status: "paused" }), "paused campaign must not run");
  assert(!campaignResearchEnabled({ ...config, active_sales_campaign_id: "other" }, campaign), "wrong campaign must not run");
});
Deno.test("discovery uses the selected audience and the remaining lifetime candidate allowance", () => {
  const { count, params } = campaignSearchParameters(campaign, 28, 3);
  assert(count === 2 && params.get("per_page") === "2", "remaining cap must win over batch size");
  assert(params.get("organization_num_employees_ranges[]") === "25,250", "audience size must be exact");
  assert(params.getAll("person_titles[]").includes("executive assistant"), "selected buyer roles must be included");
  assert(params.get("page") === "3", "discovery must progress past the first page");
  assert(campaignSearchParameters(campaign, 30, 4).count === 0, "must stop at cap");
});
Deno.test("cold copy does not fabricate growth, remote status, prior interest, price or availability", () => {
  const { bodyText } = campaignOutreachCopy({ first_name: "Jordan" }, "Example Co");
  assert(bodyText.includes("Hi Jordan"), "uses known name");
  assert(!/growing fast|noticed|saw your|you requested|\$|available on/i.test(bodyText), "unsupported personalized claims");
  assert(bodyText.includes("reply no thanks"), "clear way to stop follow-up");
});

Deno.test("campaign industry keywords reach discovery without changing the result cap", () => {
  const { count, params } = campaignSearchParameters({ ...campaign, targeting: { ...campaign.targeting, industries: ["software", "consulting"] } }, 29, 1);
  assert(count === 1 && params.get("q_keywords") === "software consulting", "industry targeting must be applied");
});

Deno.test("company exclusions match the intended domain and subdomains without suffix collisions", () => {
  const excluded = { ...campaign, targeting: { ...campaign.targeting, excluded_domains: ["example.com"] } };
  assert(campaignExcludesDomain(excluded, "https://www.example.com/about"), "www host");
  assert(campaignExcludesDomain(excluded, "teams.example.com"), "subdomain");
  assert(!campaignExcludesDomain(excluded, "notexample.com"), "unrelated suffix must remain eligible");
  assert(!campaignExcludesDomain(excluded, null), "unknown domain must wait for enrichment checks");
});

Deno.test("verified remote employers can be targeted by their exact domains", () => {
  const { params } = campaignSearchParameters({ ...campaign, targeting: { ...campaign.targeting, organization_domains: ["buffer.com", "helpscout.com"] } }, 0, 1);
  assert(params.getAll("q_organization_domains_list[]").join(",") === "buffer.com,helpscout.com", "must retain the approved employer shortlist");
});

Deno.test("automatic search respects per-run limits including zero and fractional values",()=>{
 assert(campaignSearchParameters(campaign,0,1,1).count===1,"one result must request one");
 assert(campaignSearchParameters(campaign,0,1,0).count===0,"zero must stop");
 assert(campaignSearchParameters(campaign,0,1,-1).count===0,"negative must stop");
 assert(campaignSearchParameters(campaign,0,1,NaN).count===0,"invalid must stop");
 assert(campaignSearchParameters(campaign,0,1,2.9).count===2,"integer request bound");
});
