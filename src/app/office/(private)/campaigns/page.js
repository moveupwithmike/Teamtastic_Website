import { randomUUID } from "node:crypto";
import Link from "next/link";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import {
  ASSET_FIELDS, ASSET_LINKS, buyerSignalQuery, campaignLink, CAMPAIGN_PATH,
  isCampaignId, LANDING_PAGES, publicSignalUrl,
} from "@/lib/server/office/campaigns";
import { Card, formatDate, inputClass } from "../../office-ui";
import VideoRecorder from "../distribution/render-video-recorder";
import { approveCampaign, generateCampaign, setCampaignResearch, refreshCampaignConnections } from "./actions";
import CampaignButton from "./campaign-button";
import { CampaignSettings, CampaignWorkspace } from "./sales-workspace";
import { salesWorkspaceContext } from "@/lib/server/office/sales-workspace";

const ERRORS = {
  connection_check_failed: "The connection check could not start. Research remains gated until Apollo is verified.",
  workspace_blocked: "The change could not be saved. Refresh the campaign, check its paused state, evidence dates, and provider connection, then try again.",
  unavailable: "Campaigns are unavailable. Check the Office database connection and campaign migration.",
  invalid_offer: "Choose a landing page and enter an offer of at least 10 characters.",
  research_blocked: "Research could not start. Approve this campaign, check the master switch, and verify Apollo is connected.",
  invalid_signal: "That signal is no longer available. Choose a current signal from Intent Radar.",
  generation_failed: "Eddy couldn’t generate a complete campaign. Check the AI Gateway connection or try again.",
  invalid_assets: "Each asset needs copy within its character limit. Eddy supplies the tracked links after approval.",
  review_changed: "This campaign changed or was already reviewed. Reload and review the current campaign before approving.",
  slow_down: "Several campaigns were requested recently. Try again in a minute.",
};

function CampaignResults({ campaign, results }) {
  if (results.error) return <p role="alert" className="text-amber-200">Attribution is unavailable. Refresh to try again.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="pb-3 text-left text-slate-400">Counts reflect inquiries linked to each asset. Each inquiry counts once per outcome.</caption>
        <thead><tr className="text-slate-400"><th scope="col">Asset</th><th scope="col">Inquiries</th><th scope="col">Booked calls</th><th scope="col">Paid event checkouts</th></tr></thead>
        <tbody>
          {Object.entries(ASSET_LINKS).map(([key, [label]]) => {
            const row = results.data?.find((item) => item.asset === key);
            return (
              <tr key={key} className="border-t border-white/10">
                <th scope="row" className="py-2 pr-4 font-medium">{label}</th>
                <td>{row?.inquiries ?? "—"}</td><td>{row?.booked_calls ?? "—"}</td><td>{row?.paid_checkouts ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-slate-400">Use each asset’s tracked link. Eddy credits the first tracked visit that led to the inquiry. Paid event checkouts include deposits and full payments.{results.data?.[0]?.refunds_verified ? " Fully refunded checkouts are excluded." : " The refund ledger is unavailable, so counts reflect payments received before refunds."}</p>
      <Link className="mt-3 inline-block text-sm text-purple-200 underline" href={`${CAMPAIGN_PATH}?id=${campaign.id}`}>Refresh results</Link>
    </div>
  );
}

function ApprovedAssets({ campaign }) {
  const { assets } = campaign;
  const content = {
    linkedin: assets.linkedin,
    video: assets.video_caption,
    ad_a: assets.ad_a,
    ad_b: assets.ad_b,
    email: `${assets.email_subject}\n\n${assets.email_body}`,
  };
  return (
    <div className="space-y-3">
      {Object.entries(ASSET_LINKS).map(([key, [label]]) => {
        const link = campaignLink(campaign, key);
        return (
          <details key={key} className="rounded-lg border border-white/10 p-3">
            <summary className="cursor-pointer font-medium">{label}</summary>
            <textarea readOnly aria-label={`${label} with tracked link`} className={`${inputClass} mt-3 w-full`} rows={5} value={`${content[key]}\n\n${link}`} />
          </details>
        );
      })}
    </div>
  );
}

export default async function CampaignsPage({ searchParams }) {
  await requireOfficeUser();
  const query = await searchParams;
  const db = getSupabaseAdmin();
  const columns = "id,name,offer,landing_path,signal_url,signal_summary,assets,created_at,approved_at,approved_by,research_status,targeting,candidate_limit,enrichment_limit,goal,settings_version";
  const [list, selected, signalResult] = await Promise.all([
    db.from("eddie_campaigns").select("id,offer,created_at,approved_at").order("created_at", { ascending: false }).limit(30),
    isCampaignId(query.id) ? db.from("eddie_campaigns").select(columns).eq("id", query.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    buyerSignalQuery(db).order("intent_score", { ascending: false }).order("discovered_at", { ascending: false }).limit(30),
  ]);
  const campaign = selected.data;
  const launchCheckResult = campaign ? await db.rpc("get_campaign_launch_checks", { p_campaign_id: campaign.id }) : null;
  const workspace = campaign ? await salesWorkspaceContext(db, campaign.id) : null;
  const providerResult = await db.rpc("sales_provider_readiness");
  const provider = providerResult.data;
  const signals = (signalResult.data || []).filter((signal) => publicSignalUrl(signal.source_url));
  const results = campaign?.approved_at ? await db.rpc("get_eddie_campaign_results", { p_campaign_id: campaign.id }) : null;
  const error = ERRORS[query.error] || ((list.error || selected.error) && ERRORS.unavailable);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold text-white">Eddy campaigns</h1>
        <p className="mt-2 text-slate-300">Create and review a campaign for one Teamtastic offer.</p>
      </header>
      {error && <p role="alert" className="rounded-lg border border-amber-400/40 p-3 text-amber-200">{error}</p>}
      {query.result === "connections_queued" && <p role="status" className="text-slate-200">Connection checks started. Refresh this campaign in about a minute for the results.</p>}
      {query.result === "workspace_saved" && <p role="status" className="text-emerald-200">Saved. Outreach drafts still require review before sending.</p>}
      {query.result === "outreach_review_saved" && <p role="status" className="text-emerald-200">Your outreach review was saved. This action did not send an email.</p>}
      {query.warning === "review_history_unavailable" && <p role="alert" className="rounded-lg border border-amber-400/40 p-3 text-amber-200">{query.result === "outreach_review_saved" ? "The review history entry could not be recorded. Your review remains saved; do not submit it again just to repair history." : "The review history entry could not be recorded either. Check the current draft before trying again."}</p>}
      {query.result === "drafted" && <p role="status" className="text-emerald-200">Campaign drafted. Review and edit the assets below.</p>}
      {query.result === "approved" && <p role="status" className="text-emerald-200">Campaign approved. The assets and tracked links are ready to use.</p>}
      {query.result === "already_reviewed" && <p role="status" className="text-amber-200">This campaign was already reviewed. The saved version is shown below.</p>}
      {query.result === "researching" && <p role="status" className="text-emerald-200">Customer research started. Each outreach message still needs your approval and outbound launch clearance.</p>}
      {query.result === "paused" && <p role="status" className="text-amber-200">Campaign research and cold outreach are paused.</p>}
      {!list.error && <Card title="New campaign">
        {signalResult.error && <p className="text-amber-200">Buyer signals are unavailable. You can still prepare your own offer.</p>}
          <form action={generateCampaign} className="space-y-3">
            <input type="hidden" name="request_id" value={randomUUID()} />
            <label className="block">Teamtastic offer
              <textarea required name="offer" minLength={10} maxLength={1200} rows={3} className={`${inputClass} mt-1 w-full`} placeholder="What can a buyer book, and what is included?" />
            </label>
            <label className="block">Buyer signal
              <select name="signal_id" defaultValue="" className={`${inputClass} mt-1 w-full`}>
                <option value="">Use my offer without an external buyer signal</option>
                {signals.map((signal) => <option key={signal.id} value={signal.id}>{(signal.title || signal.excerpt).slice(0, 110)} · {signal.intent_score}/100 · {formatDate(signal.discovered_at)}</option>)}
              </select>
            </label>
            <label className="block">Landing page
              <select name="landing_path" className={`${inputClass} mt-1 w-full`}>
                {LANDING_PAGES.map(([path, label]) => <option key={path} value={path}>{label}</option>)}
              </select>
            </label>
            <CampaignButton pendingLabel="Generating…">Generate campaign</CampaignButton>
          </form>
      </Card>}
      {campaign && (
        <Card title={campaign.approved_at ? "Approved campaign" : "Review campaign"}>
          <div className="mb-4 space-y-2 text-sm">
            <p className="whitespace-pre-wrap text-slate-200">{campaign.offer}</p>
            {publicSignalUrl(campaign.signal_url) ? <a className="text-purple-200 underline" href={publicSignalUrl(campaign.signal_url)} target="_blank" rel="noreferrer">Buyer signal · {campaign.signal_summary}</a> : <p className="text-slate-400">Owner-selected offer. No external buyer intent claimed.</p>}
            {campaign.approved_at && <p className="text-slate-400">Approved {formatDate(campaign.approved_at)} by {campaign.approved_by}</p>}
          </div>
          {campaign.approved_at ? <ApprovedAssets campaign={campaign} /> : (
            <form action={approveCampaign} className="space-y-3">
              <input type="hidden" name="id" value={campaign.id} />
              <input type="hidden" name="version" value={campaign.settings_version} />
              {Object.entries(ASSET_FIELDS).map(([key, [label, maxLength]]) => (
                <label key={key} className="block">{label}
                  <textarea name={key} required maxLength={maxLength} rows={maxLength > 150 ? 4 : 2} defaultValue={campaign.assets[key]} className={`${inputClass} mt-1 w-full`} />
                </label>
              ))}
              <CampaignButton pendingLabel="Approving…">Approve all assets</CampaignButton>
              <p className="text-sm text-slate-400">Approval saves the bundle and creates its tracked links. Publish the assets or send the email when you’re ready.</p>
            </form>
          )}
          {campaign.approved_at && (
            <details className="mt-4 rounded-lg border border-white/10 p-3">
              <summary className="cursor-pointer font-medium">Create the approved short video</summary>
              <VideoRecorder key={campaign.id} downloadName={`teamtastic-${campaign.id}`} videoCards={[
                campaign.assets.video_hook, campaign.assets.video_middle, campaign.assets.video_cta,
              ]} />
            </details>
          )}
        </Card>
      )}
      {campaign && <Card title={`${campaign.name} · ${campaign.research_status === "researching" ? "Researching" : "Off"}`}>
        <p className="text-sm text-slate-300">{campaign.targeting.locations.join(", ")} · {campaign.targeting.employee_min}–{campaign.targeting.employee_max} employees · {campaign.targeting.titles.join(", ")}</p>
        <p className="mt-3 text-sm text-slate-300">At most {campaign.candidate_limit} research candidates, {campaign.enrichment_limit} contact enrichments in total and 5 per day. Existing Apollo credits only. No advertising spend. A candidate is not an interested lead.</p>
        <p className="mt-3 text-sm">Apollo: {provider?.fresh && provider?.apollo ? "Connection verified" : "Connection check required"}. Outbound messages require launch sign-off and individual approval, capped at 5 per weekday.</p>
        <form action={refreshCampaignConnections} className="mt-3"><input type="hidden" name="id" value={campaign.id}/><button className="text-sm text-purple-200 underline">Check provider connections</button></form>
        <form action={setCampaignResearch} className="mt-4">
          <input type="hidden" name="id" value={campaign.id}/><input type="hidden" name="enabled" value={campaign.research_status === "researching" ? "false" : "true"}/>
          <button className="rounded-lg bg-purple-600 px-4 py-2 font-semibold disabled:opacity-40" disabled={campaign.research_status !== "researching" && (!campaign.approved_at || !provider?.fresh || !provider?.apollo)}>
            {campaign.research_status === "researching" ? "Turn Eddy off" : "Turn on customer research"}
          </button>
        </form>
        <Link href="/office/activation" className="mt-3 inline-block text-sm text-purple-200 underline">Review outbound launch checks</Link>
      </Card>}
      {campaign && <Card title="Launch checks">
        {launchCheckResult?.error ? <p role="alert">Launch checks are unavailable. Sending remains gated.</p> : <ul className="space-y-2">{(launchCheckResult?.data || []).map((check) => <li key={check.key} className={check.passed ? "text-emerald-300" : "text-amber-200"}>{check.passed ? "Passed" : "Pending"} · {check.label}{check.ends_at && !check.passed ? ` · ends ${formatDate(check.ends_at)}` : ""}</li>)}</ul>}
        <Link href="/office/final-certification" className="mt-3 inline-block text-sm text-purple-200 underline">Complete owner verification and sign-off</Link>
      </Card>}
      {campaign && <CampaignSettings campaign={campaign} />}
      {campaign && workspace && <CampaignWorkspace campaign={campaign} result={workspace} />}
      {results && <Card title="Campaign results"><CampaignResults campaign={campaign} results={results} /></Card>}
      {!list.error && <Card title="Recent campaigns">
        {!list.data?.length ? <p className="text-slate-400">Your drafts and approved campaigns will appear here.</p> : (
          <ul className="space-y-2">
            {list.data.map((item) => (
              <li key={item.id} className="flex items-baseline gap-3 text-sm">
                <Link href={`${CAMPAIGN_PATH}?id=${item.id}`} className="text-purple-200 underline">{item.offer.slice(0, 120)}</Link>
                <span className="text-slate-400">{item.approved_at ? "Approved" : "Draft"}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>}
    </div>
  );
}
