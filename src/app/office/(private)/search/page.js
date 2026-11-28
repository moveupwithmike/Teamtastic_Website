import Link from "next/link";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { searchSnapshotIsStale } from "@/lib/server/office/search-console";
import { Card, inputClass, buttonClass, formatDate } from "../../office-ui";
import { refreshSearchReport, reviewSearchSuggestion } from "./actions";

export const metadata = { title: "Search performance | Teamtastic Office" };

export default async function SearchPage({ searchParams }) {
  await requireOfficeUser();
  const params = await searchParams;
  const db = getSupabaseAdmin();
  const [snapshots, suggestions, outcomes, failure] = await Promise.all([
    db.from("marketing_performance_snapshots").select("metrics,fetched_at,error").eq("platform", "google_search_console").is("error", null).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("search_content_suggestions").select("*").order("created_at", { ascending: false }).limit(100),
    db.rpc("get_search_page_outcomes", { p_days: 28 }),
    db.from("agent_log").select("error,created_at").eq("agent_name", "search-console").eq("outcome", "failed").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const unavailable = snapshots.error || suggestions.error || outcomes.error;
  const snapshot = snapshots.data;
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
        <div><h2 className="text-3xl font-bold">Search performance</h2><p className="mt-2 text-slate-400">Google searches, content suggestions, and the pages that generate inquiries and booked calls.</p></div>
        <form action={refreshSearchReport}><button className={buttonClass}>Refresh search data</button></form>
      </div>
      {unavailable && <p role="alert" className="text-amber-200">Search reporting is unavailable. Check the reporting migration and retry.</p>}
      {params.error && <p role="alert" className="text-amber-200">The request could not finish. Check the connection status and retry. A suggestion may already have been reviewed.</p>}
      {params.reviewed && <p role="status" className="text-emerald-200">Your content decision was saved.</p>}
      <Card title="Google Search Console">
        <p className={snapshot && !lastFailed && !stale ? "text-emerald-200" : "text-amber-200"}>
          {lastFailed ? "The latest import failed. " + failure.data.error : stale ? "The last successful import is over 48 hours old." : snapshot ? "Connected and verified against Google." : "Waiting for the first successful import."}
        </p>
        {snapshot && <p className="mt-2 text-sm text-slate-400">{metrics.property} · Last imported {formatDate(snapshot.fetched_at)} · Search period {metrics.startDate} through {metrics.endDate} · {metrics.top_queries?.length || 0} query/page combinations</p>}
        <p className="mt-2 text-sm text-slate-400">Imports run daily at 12:00 UTC. Reports use 28 days of finalized web-search data ending three days ago.</p>
        {metrics?.truncated && <p className="mt-2 text-amber-200">This import reached the row limit. The report contains a subset of search results.</p>}
      </Card>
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
      <Card title="Eddy’s content suggestions">
        <p className="mb-5 text-sm text-slate-400">Review the search evidence, edit the proposed title and brief, and approve the content work you want Eddy to prepare.</p>
        {!(suggestions.data || []).length && <p className="text-slate-400">Suggestions appear after an import finds relevant searches with at least 10 impressions.</p>}
        <div className="space-y-5">{(suggestions.data || []).map((item) => <form key={item.id} action={reviewSearchSuggestion} className="space-y-3 rounded-xl border border-white/10 p-4">
          <input type="hidden" name="id" value={item.id}/>
          <p className="text-sm text-purple-200">{item.kind === "article" ? "Article suggestion" : "Page update"} · {item.status} · {item.target_path}</p>
          <label className="block text-sm">Proposed title<input name="title" defaultValue={item.title} required maxLength={250} readOnly={item.status !== "proposed"} className={inputClass}/></label>
          <p className="text-sm text-slate-300">Search “{item.query}” · {item.evidence.impressions} impressions · {item.evidence.clicks} clicks · {(100 * item.evidence.ctr).toFixed(1)}% click-through rate · Average position {Number(item.evidence.position).toFixed(1)}</p>
          <p className="text-xs text-slate-500">Observed page {item.evidence.ranking_page} · {item.evidence.start_date} through {item.evidence.end_date}</p>
          <label className="block text-sm">Content brief<textarea name="brief" defaultValue={item.brief} required maxLength={12000} rows={8} readOnly={item.status !== "proposed"} className={inputClass}/></label>
          {item.status === "proposed" ? <><label className="block text-sm">Your notes<textarea name="notes" rows={2} maxLength={2000} className={inputClass}/></label>
            <div className="flex flex-wrap gap-3"><button name="decision" value="approved" className={buttonClass}>Approve content brief</button><button name="decision" value="rejected" className="rounded-lg border border-white/15 px-4 py-2">Reject suggestion</button></div>
          </> : <p className="text-xs text-slate-400">Reviewed {formatDate(item.decided_at)}{item.decision_notes ? " · " + item.decision_notes : ""}</p>}
        </form>)}</div>
      </Card>
    </div>
  );
}
