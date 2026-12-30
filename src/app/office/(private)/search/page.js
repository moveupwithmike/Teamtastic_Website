import Link from "next/link";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { searchSnapshotIsStale } from "@/lib/server/office/search-console";
import { Card, inputClass, buttonClass, formatDate } from "../../office-ui";
import { refreshSearchReport, reviewSearchSuggestion } from "./actions";

import { searchOwner, draftTable } from "@/lib/server/office/search-drafts";
import { prepareWeeklyBlog } from "./draft-actions";
import { Draft, Keywords, SiteHealth } from "./search-panels";

export const maxDuration = 120;
const messages = {
  daily_limit:"Eddy has reached three writing attempts for today. Try again after midnight UTC.",
  weekly_limit:"This week’s blog has used its three attempts. Review the source or choose a new brief.",
  storage_unavailable:"The draft reservation could not be verified. Check the writer migration before retrying.",
  owner:"Only the designated SEO owner can request or decide on copy.",
  invalid_copy:"Check length and links. Use internal paths only and remove HTML or placeholders.",
  duplicate:"A brief for this page already exists. Review it below.",
  conflict:"The draft changed or is already in progress. Refresh before retrying.",
  already_scheduled:"This week’s blog is already in the queue.",
  no_topic:"Add a new topic for Eddy. The current suggestions have been used.",
  writer_unavailable:"The AI gateway is unavailable. Your brief is saved.",
  write_failed:"Drafting failed. Check the source page, voice library and AI gateway before retrying.",
  paused:"Eddy is paused. No writing request was made.",
  brief_unavailable:"An approved owner brief and working draft storage are required.",
  written:"Eddy’s private draft is ready for review.",
  review:"Your edits are saved.",
  approved:"Copy approved for website review. Nothing has been published.",
  rejected:"Copy rejected. Nothing has been published.",
  created:"Topic added. Edit and approve the brief below.",
};
export const metadata = { title: "SEO & Organic Growth | Teamtastic Office" };

export default async function SearchPage({ searchParams }) {
  const owner = searchOwner(await requireOfficeUser());
  const params = (await searchParams) || {};
  const db = getSupabaseAdmin();
  const [snapshots, suggestions, outcomes, failure, drafts] = await Promise.all([
    db.from("marketing_performance_snapshots").select("metrics,fetched_at,error").eq("platform", "google_search_console").is("error", null).order("fetched_at", { ascending: false }).limit(2),
    db.from("search_content_suggestions").select("*").order("created_at", { ascending: false }).limit(100),
    db.rpc("get_search_page_outcomes", { p_days: 28 }),
    db.from("agent_log").select("error,created_at").eq("agent_name", "search-console").eq("outcome", "failed").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    owner ? db.from(draftTable).select("*,suggestion:search_content_suggestions(*)").order("updated_at", {ascending:false}).limit(100) : {data:[],error:null},
  ]);
  const draftMap = new Map((drafts.data || []).map(d => [d.suggestion_id,d]));
  const queue = [...(suggestions.data || [])];
  // A fresh draft can belong to a brief outside the newest 100 suggestions.
  for (const {suggestion} of drafts.data || []) {
    if (suggestion && !queue.some(item=>item.id===suggestion.id)) queue.push(suggestion);
  }
  const priority = item => {
    const draft = draftMap.get(item.id);
    if (draft) return ["review","failed","writing"].includes(draft.status) ? 0 : 4;
    return item.status === "approved" ? 1 : item.status === "proposed" ? 2 : 3;
  };
  queue.sort((a,b)=>priority(a)-priority(b));
  const pending = queue.filter(item=>draftMap.get(item.id)?.status === "review");
  const unavailable = snapshots.error || suggestions.error || outcomes.error;
  const snapshot = snapshots.data?.[0];
  const metrics = snapshot?.metrics;
  const lastFailed = failure.data && (!snapshot || failure.data.created_at > snapshot.fetched_at);
  const stale = snapshot && searchSnapshotIsStale(snapshot.fetched_at);
  const pageMap = new Map((metrics?.pages || []).map((row) => [row.page, { ...row, inquiries: 0, booked_calls: 0, google_organic_inquiries: 0, google_organic_booked_calls: 0 }]));
  for (const row of outcomes.data || []) {
    pageMap.set(row.page, { clicks: null, impressions: null, ...pageMap.get(row.page), ...row });
  }
  const pages = [...pageMap.values()].sort((a, b) => b.inquiries - a.inquiries || (b.impressions || 0) - (a.impressions || 0));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h2 className="text-3xl font-bold">SEO &amp; Organic Growth</h2><p className="mt-2 text-slate-400">Google searches, content suggestions, and the pages that generate inquiries and booked calls.</p></div>
        {owner && <form action={refreshSearchReport}><button className={buttonClass}>Refresh search data & site checks</button></form>}
      </div>
      <nav className="flex flex-wrap gap-4 text-sm text-purple-200" aria-label="SEO sections">
        <a href="#coverage">Indexing</a><a href="#keywords">Keywords</a><a href="#briefs">Briefs &amp; drafts</a>
        {!!pending.length && <a href={"#work-" + pending[0].id} className="font-semibold text-amber-200">{pending.length} awaiting your approval</a>}
      </nav>
      {unavailable && <p role="alert" className="text-amber-200">Search reporting is unavailable. Check the reporting migration and retry.</p>}
      {params.error && <p role="alert" className="text-amber-200">{Object.hasOwn(messages,params.error) ? messages[params.error] : "Could not finish. Refresh and check the current status."}</p>}
      {drafts.error && <p role="alert" className="text-amber-200">Private draft storage is unavailable. Check the blog drafts migration.</p>}
      {!owner && <p className="text-sm text-slate-400">Only the designated owner can review briefs and private copy.</p>}
      {params.saved && Object.hasOwn(messages,params.saved) && <p role="status" className="text-emerald-200">{messages[params.saved]}</p>}
      {params.reviewed && <p role="status" className="text-emerald-200">Your content decision was saved.</p>}
      <Card title="Google Search Console">
        <p className={snapshot && !lastFailed && !stale ? "text-emerald-200" : "text-amber-200"}>
          {lastFailed ? "The latest import failed. " + failure.data.error : stale ? "The last successful import is over 48 hours old." : snapshot ? "Connected and verified against Google." : "Waiting for the first successful import."}
        </p>
        {snapshot && <p className="mt-2 text-sm text-slate-400">{metrics.property} · Last imported {formatDate(snapshot.fetched_at)} · Search period {metrics.startDate} through {metrics.endDate} · {metrics.top_queries?.length || 0} query/page combinations</p>}
        <p className="mt-2 text-sm text-slate-400">Imports run daily at 12:00 UTC. Reports use 28 days of finalized web-search data ending three days ago.</p>
        {metrics?.truncated && <p className="mt-2 text-amber-200">This import reached the row limit. The report contains a subset of search results.</p>}
      </Card>
      <SiteHealth monitor={metrics?.seo} previous={snapshots.data?.[1]?.metrics?.seo} stale={stale || lastFailed}/>
      <Keywords metrics={metrics} owner={owner}/>
      <Card title="Pages that generate inquiries and bookings">
        <p className="mb-4 text-sm text-slate-400">Search metrics cover the Google search period above. Inquiry cohorts cover the past 28 days, with their current booking status. Booked calls count each inquiry once. Canceled and marked test bookings are excluded.</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr className="text-slate-400"><th className="py-2 pr-4">Entry page</th><th className="pr-4">Google clicks</th><th className="pr-4">Impressions</th><th className="pr-4">All inquiries</th><th className="pr-4">Booked calls</th><th className="pr-4">Google organic inquiries</th><th>Google organic booked calls</th></tr></thead>
          <tbody>{pages.map((row) => <tr key={row.page} className="border-t border-white/10">
            <th scope="row" className="max-w-sm break-words py-3 pr-4 font-medium"><Link href={"https://www.teamtastic.events" + row.page} className="text-purple-200 underline">{row.page}</Link></th>
            <td>{row.clicks ?? "—"}</td><td>{row.impressions ?? "—"}</td><td>{row.inquiries}</td><td>{row.booked_calls}</td><td>{row.google_organic_inquiries}</td><td>{row.google_organic_booked_calls}</td>
          </tr>)}</tbody>
        </table></div>
        {!pages.length && <p className="mt-4 text-slate-400">No page results are available yet.</p>}
        <p className="mt-4 text-xs text-slate-500">Entry pages are captured for the browser session. Older inquiries use the landing page originally saved. Search Console reports aggregate searches, so individual search terms cannot be linked to individual people.</p>
      </Card>
      <Card title="Briefs & private drafts" id="briefs">
        <p className="mb-5 text-sm text-slate-400">Review the evidence saved when each brief was proposed. Approve a brief to prioritize it. Review finished copy separately before any website release.</p>
        {owner && process.env.EDDY_SEO_WEEKLY_DRAFTS === "true" && <form action={prepareWeeklyBlog} className="mb-5 space-y-3">
          <p className="text-sm text-purple-200">Every Monday, Eddy drafts one private blog. Writing is limited to three attempts per UTC day across all briefs and three attempts per weekly slot. Approved briefs come first, then search opportunities or product topics. Missed weeks retry during the same week. Only you can approve the copy.</p>
          <button className={buttonClass}>Prepare this week’s blog</button>
        </form>}
        {!queue.length && <p className="text-slate-400">Suggestions appear after an import finds buying questions or relevant searches with at least 10 impressions.</p>}
        <div className="space-y-5">{queue.map((item) => <article id={"work-" + item.id} key={item.id} className="scroll-mt-36 rounded-xl border border-white/10 p-4">
          <form action={reviewSearchSuggestion} className="space-y-3">
          <input type="hidden" name="id" value={item.id}/>
          <p className="text-sm text-purple-200">{item.kind === "article" ? "Article suggestion" : "Page update"} · {item.status} · {item.target_path}</p>
          {item.kind === "article" && /ice\s*breaker/i.test(item.query) && <p className="text-sm text-amber-200">This topic overlaps the existing <a className="underline" href="https://www.teamtastic.events/blog/virtual-icebreaker-games">icebreaker guide</a>. Consider updating that guide instead.</p>}
          <label className="block text-sm">Proposed title<input name="title" defaultValue={item.title} required maxLength={250} readOnly={!owner || draftMap.has(item.id) || item.status !== "proposed"} className={inputClass}/></label>
          {item.evidence.source !== "google_search_console" ? <p className="text-sm text-slate-300">{{owner_topic:"Owner topic",eddy_weekly:"Eddy topic",keyword_planner:"Keyword Planner"}[item.evidence.source] || "Topic"} · {item.query}</p> : <><p className="text-sm text-slate-300">Search “{item.query}” · {item.evidence.impressions} impressions · {item.evidence.clicks} clicks · {(100 * item.evidence.ctr).toFixed(1)}% click-through rate · Average position {Number(item.evidence.position).toFixed(1)}</p>
          <p className="text-xs text-slate-500">Observed page {item.evidence.ranking_page} · {item.evidence.start_date} through {item.evidence.end_date}</p></>}
          <label className="block text-sm">Content brief<textarea name="brief" defaultValue={item.brief} required maxLength={12000} rows={8} readOnly={!owner || draftMap.has(item.id) || item.status !== "proposed"} className={inputClass}/></label>
          {item.status === "proposed" ? !draftMap.has(item.id) && owner && <><label className="block text-sm">Your notes<textarea name="notes" rows={2} maxLength={2000} className={inputClass}/></label>
            <div className="flex flex-wrap gap-3"><button name="decision" value="approved" className={buttonClass}>Approve content brief</button><button name="decision" value="rejected" className="rounded-lg border border-white/15 px-4 py-2">Reject suggestion</button></div>
          </> : <p className="text-xs text-slate-400">Reviewed {formatDate(item.decided_at)}{item.decision_notes ? " · " + item.decision_notes : ""}</p>}
        </form>
          {owner && !drafts.error && (item.status === "approved" || draftMap.has(item.id)) && <Draft key={draftMap.get(item.id)?.revision} item={item} draft={draftMap.get(item.id)}/>}
        </article>)}</div>
      </Card>
    </div>
  );
}
