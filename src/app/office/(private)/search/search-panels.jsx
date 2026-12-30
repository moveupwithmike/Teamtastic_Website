import { writingInProgress } from "@/lib/server/office/search-drafts";
import { Card, KpiTile, buttonClass, inputClass, formatDate } from "../../office-ui";
import { EVENTS_ORIGIN } from "@/lib/events-seo";
import { monitorSummary } from "@/lib/server/office/search-monitor";
import { priorityPages } from "@/lib/server/office/search-pages";
import { rankKeywords, topicSeeds } from "@/lib/server/office/search-keywords";
import { addBlogTopic, decideSearchDraft, writeSearchDraft } from "./draft-actions";

const consoleUrl = "https://search.google.com/search-console/index?resource_id=sc-domain%3Ateamtastic.events";
const labels = {indexed:"Indexed", discovered:"Awaiting crawl", crawled:"Crawled, not indexed", excluded:"Excluded", unknown:"Unknown"};

export function SiteHealth({monitor, previous, stale}) {
  const summary = monitorSummary(monitor);
  const last = monitorSummary(previous);
  const comparable = last && summary && !last.unknown && !summary.unknown && last.total === summary.total;
  const delta = comparable ? summary.indexed - last.indexed : 0;
  const rows = monitor?.rows || [];
  function report(row) {
    return <div key={row.path} className="grid gap-1 border-t border-white/10 py-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] md:gap-4">
      <div className="min-w-0">
        <a href={EVENTS_ORIGIN + row.path} className="break-words font-medium text-purple-200 underline">{row.path}</a>
        <p className="mt-1 text-xs text-slate-400">Inspected {formatDate(row.checkedAt)} · Last crawl {formatDate(row.index.lastCrawl)}</p>
      </div>
      <div><p className={row.index.state === "indexed" ? "text-emerald-300" : "text-amber-200"}>{labels[row.index.state]}</p>
        <p className="text-xs text-slate-400">{row.index.reason}</p>
        {row.index.canonical && row.index.canonical !== EVENTS_ORIGIN + row.path && <p className="break-all text-xs">Google canonical {row.index.canonical}</p>}
        {row.issues.map(issue => <p className="text-sm text-rose-200" key={issue}>{issue}</p>)}
      </div>
    </div>;
  }
  return <Card id="coverage" title="Indexing & site health">
    {stale && <p role="alert" className="mb-3 text-amber-200">These are historical checks. Refresh before acting.</p>}
    {summary ? <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile label="Indexed" value={summary.indexed + " / " + summary.total} tone="green" detail={comparable ? (delta>0?"+":"")+delta+" since previous report" : "Verified by Google"}/>
        <KpiTile label="Not indexed" value={summary.total-summary.indexed-summary.unknown} tone="gold"/>
        <KpiTile label="Unknown" value={summary.unknown} detail="Pending or unavailable"/>
        <KpiTile label="Pages to check" value={summary.pagesWithIssues} tone={summary.pagesWithIssues ? "red":"green"}/>
      </div>
      <p className="my-4 text-sm text-slate-300">Checked {monitor.checked} public pages and requested {monitor.inspected} Google inspections this run. Priority pages are checked daily. Other results expire after seven days.</p>
      {monitor.issues.map(issue => <p className="break-words text-sm text-rose-200" key={issue}>{issue}</p>)}
      {summary.priority.map(report)}
      <details className="mt-3"><summary className="cursor-pointer font-medium text-purple-200">All other pages · issues first</summary>
        {rows.filter(r=>!priorityPages.includes(r.path)).sort((a,b)=>b.issues.length-a.issues.length).map(report)}
      </details>
    </> : <p className="text-sm text-slate-300">No inspection report yet. Refresh search data to check the site. Google impressions alone cannot confirm indexing.</p>}
    <p className="mt-4 text-sm text-slate-400">For a missing sales page, check its live URL in <a className="text-purple-200 underline" href={consoleUrl}>Search Console</a>. Review the canonical and page checks before requesting a crawl. Google decides when to index it.</p>
  </Card>;
}

export function Keywords({metrics,owner}) {
  const keywords = rankKeywords(metrics?.top_queries || []).slice(0,12);
  const planner = metrics?.planner;
  return <Card id="keywords" title="Keywords worth reviewing">
    <p className="mb-3 text-sm text-slate-400">Buying questions come first, then visibility, ranking and missed clicks. Each line is an observed search and page pair.</p>
    {keywords.map(row => <div key={row.page + ":" + row.query} className="flex flex-wrap justify-between gap-2 border-t border-white/10 py-3 text-sm">
      <div className="min-w-0 break-words"><span className="mr-2 text-xs font-semibold uppercase text-purple-300">{row.intent}</span>{row.query}
        <p className="mt-1 text-xs text-slate-400">{row.page}</p></div>
      <span className="text-slate-300">{row.impressions} impressions · {row.clicks} clicks · Position {Number(row.position).toFixed(1)}</span>
    </div>)}
    {!keywords.length && <p className="text-sm">No matching searches in the latest report.</p>}
    <h3 className="mb-2 mt-5 font-semibold">Explore more topics</h3>
    {planner?.status === "HTTP 403 · DEVELOPER_TOKEN_NOT_APPROVED" ?
      <div className="space-y-2 text-sm">
        <p className="text-amber-200">Google hasn’t approved Keyword Planner access. Search Console results above are still available.</p>
        {owner && <p>Check brand verification and request Basic access for keyword research in the reporting project’s <a className="text-purple-200 underline" href="https://console.cloud.google.com/google/ads-apis/overview" target="_blank" rel="noreferrer">Google Ads API overview</a>. Eddy will retry during the next daily check.</p>}
        <p className="text-slate-400">These product ideas have no verified search volume.</p>
      </div> : planner?.status === "ready" ? <><p className="text-xs text-slate-400">US English · Estimated monthly searches · Competition measures advertisers only.</p>
      {planner.ideas.map(row=><p key={row.query} className="mt-2 text-sm">{row.query} · {row.searches ?? "Unknown"} searches · {row.adCompetition} ad competition</p>)}
      {!planner.ideas.length && <p>No matching Keyword Planner ideas.</p>}</> :
      <p className="text-sm text-slate-400">Keyword Planner {planner?.status || "has no report"}. The following ideas come from our offers and have no verified search volume.</p>}
    {(!planner?.ideas?.length) && <ul className="my-2 list-inside list-disc text-sm">{topicSeeds.map(topic=><li key={topic}>{topic}</li>)}</ul>}
    {owner && <form action={addBlogTopic} className="mt-4 flex flex-wrap items-end gap-3">
      <label className="min-w-0 grow text-sm">Start a blog brief<input name="query" list="topic-options" className={inputClass} minLength={4} maxLength={180} placeholder="Choose a keyword or enter a topic" required/></label>
      <datalist id="topic-options">{[...new Set([...keywords.map(row=>row.query), ...(planner?.ideas || []).map(row=>row.query), ...topicSeeds])].map(topic=><option value={topic} key={topic}/>)}</datalist>
      <button className={buttonClass}>Create brief</button>
    </form>}
  </Card>;
}

export function Draft({item,draft}) {
  if (!draft || ["failed","writing"].includes(draft.status)) {
    const busy = writingInProgress(draft);
    return <form action={writeSearchDraft} className="mt-4">
      <input type="hidden" name="id" value={item.id}/>
      {draft?.status === "failed" && <p className="mb-2 text-amber-200">Eddy couldn’t finish the draft. Your brief is saved.</p>}
      <button className={buttonClass} disabled={busy}>{busy ? "Writing… refresh shortly" : draft ? "Retry draft" : item.target_path.startsWith("/blog/") ? "Write blog draft" : "Draft page copy"}</button>
    </form>;
  }
  const locked = draft.status !== "review";
  return <form action={decideSearchDraft} className="mt-4 space-y-3 border-t border-white/10 pt-4">
    <input type="hidden" name="id" value={item.id}/><input type="hidden" name="revision" value={draft.revision}/>
    <h3 className="font-semibold text-purple-200">{locked ? "Copy " + draft.status + " · " + formatDate(draft.decided_at) : "Review Eddy’s draft"}</h3>
    <label className="block text-sm">Search title<input className={inputClass} name="title" required readOnly={locked} maxLength={160} defaultValue={draft.title}/></label>
    <label className="block text-sm">Meta description<textarea className={inputClass} name="description" required readOnly={locked} rows={2} maxLength={300} defaultValue={draft.description}/></label>
    <label className="block text-sm">Copy in Markdown<textarea className={inputClass + " leading-relaxed"} name="body" required readOnly={locked} rows={18} minLength={200} maxLength={30000} defaultValue={draft.body}/></label>
    <p className="text-sm text-slate-400">Check facts, links and current prices. Approval locks this version for website review. Nothing is published automatically.</p>
    {!locked && <div className="flex flex-wrap gap-3">
      <button name="decision" value="review" className="rounded-lg border border-white/20 px-4 py-2 text-sm">Save edits</button>
      <button name="decision" value="approved" className={buttonClass}>Approve copy</button>
      <button name="decision" value="rejected" className="text-sm text-rose-200">Reject copy</button>
    </div>}
  </form>;
}
