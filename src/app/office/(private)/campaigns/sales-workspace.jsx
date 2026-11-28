import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Card, inputClass, formatDate } from "../../office-ui";
import { EVENT_TYPES, INTENT_KINDS, reviewedEvidence, validEvidenceUrl } from "@/lib/server/office/sales-workspace";
import { saveSalesCampaignSettings, recordCampaignSignal, recordCampaignCost, draftPersonalizedOutreach, generateSavedCampaignAssets, reviewSalesCampaignOutreach } from "./sales-actions";
import OutreachEvidence from "./outreach-evidence";
import CampaignButton from "./campaign-button";
const money = (cents) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(cents) / 100);
const label = (value) => value.replaceAll("_", " ");

export function CampaignSettings({ campaign }) {
  const target = campaign.targeting || {};
  return <Card title="Audience and research limits">
    <p className="mb-3 text-sm text-slate-400">Pause research before changing settings. Research runs on the existing weekday schedule. Outreach follows the approved sequence and existing launch controls.</p>
    <form action={saveSalesCampaignSettings} className="grid gap-3 md:grid-cols-2">
      <input type="hidden" name="id" value={campaign.id}/><input type="hidden" name="version" value={campaign.settings_version}/>
      {[["name", "Campaign name", campaign.name], ["goal", "Goal", campaign.goal], ["titles", "Job titles, separated by commas", target.titles?.join(", ")], ["seniorities", "Seniorities, separated by commas", target.seniorities?.join(", ")], ["locations", "Locations, separated by commas", target.locations?.join(", ")], ["industries", "Industry keywords", target.industries?.join(", ")], ["excluded_domains", "Excluded company domains", target.excluded_domains?.join(", ")]].map(([name, title, value]) => <label key={name}>{title}<input name={name} defaultValue={value || ""} className={`${inputClass} mt-1 w-full`} disabled={campaign.research_status !== "paused"}/></label>)}
      {[["employee_min", "Minimum employees", target.employee_min, 1, 1000000], ["employee_max", "Maximum employees", target.employee_max, 1, 1000000], ["candidate_limit", "Research candidate cap", campaign.candidate_limit, 1, 30], ["enrichment_limit", "Total enrichment allowance", campaign.enrichment_limit, 0, 25]].map(([name, title, value, min, max]) => <label key={name}>{title}<input type="number" name={name} defaultValue={value} min={min} max={max} required className={`${inputClass} mt-1 w-full`} disabled={campaign.research_status !== "paused"}/></label>)}
      {campaign.research_status === "paused" && <CampaignButton pendingLabel="Saving…">Save audience and limits</CampaignButton>}
    </form>
    {!campaign.approved_at && <form action={generateSavedCampaignAssets} className="mt-4"><input type="hidden" name="id" value={campaign.id}/><CampaignButton pendingLabel="Generating…">Generate campaign assets for review</CampaignButton></form>}
  </Card>;
}

export function CampaignWorkspace({ campaign, result }) {
  if (result.error || !result.data) return <Card title="Sales workspace"><p role="alert">Sales pipeline and cost reporting are unavailable. Existing campaign controls remain available.</p></Card>;
  const { pipeline = [], campaigns = [], costs = [] } = result.data;
  const summary = campaigns.find((row) => row.id === campaign.id);
  const companies = [...new Map(pipeline.filter((row) => row.company_id).map((row) => [row.company_id, row])).values()];
  return <>
    <Card title="Prospect to booking">
      <p className="mb-3 text-sm text-slate-400">Research → verified contact → outreach approved → contacted → replied → qualified opportunity → proposal → paid booking. Showing up to {result.data.pipeline_limit || 100} recent contacts. Candidate discovery alone does not create an interested lead.</p>
      {summary && <p className="mb-3 text-sm">{summary.research_candidates} research candidates · {summary.contacts} contacts · {summary.replies} replies · {summary.qualified_opportunities} qualified opportunities</p>}
      {!pipeline.length ? <p>No campaign contacts yet. Research and enrichment results will appear here.</p> : <div className="space-y-3">{pipeline.map((row) => {
        const evidence = reviewedEvidence(row.signals, row.company_id);
        const blocked = ["suppressed", "not_interested", "converted", "disqualified"].includes(row.status);
        const waiting = blocked ? `Stopped: ${label(row.status)}` : row.last_inbound_at ? "Reply needs review" : row.drafts?.some((draft) => ["review", "draft"].includes(draft.status)) ? "Awaiting outreach review" : row.last_outbound_at ? "Waiting for response" : "Review contact and evidence";
        return <details key={row.prospect_id} className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer">{row.full_name || "Contact"} · {row.company_name} · {row.stage}</summary>
          <p className="mt-2 text-sm">{row.job_title} · {waiting}</p><p className="text-sm text-slate-400">Next action: {row.next_action?.title || "No open task"}{row.next_action?.due_at ? ` · ${formatDate(row.next_action.due_at)}` : ""}</p>
          <div className="my-3 space-y-2">{!evidence.length && <p className="text-sm text-slate-400">No current, reviewed buying or company-activity evidence. Personalization will use company and role fit only.</p>}{(row.signals || []).map((signal) => <div key={signal.id} className="text-sm"><p>{signal.evidence}</p><p className="text-slate-400">{label(signal.intent_kind || "unreviewed_company_news")} · {label(signal.event_type || "company_news")} · observed {formatDate(signal.observed_at)} · expires {formatDate(signal.expires_at)}</p>{validEvidenceUrl(signal.source_url) && <a href={validEvidenceUrl(signal.source_url)} target="_blank" rel="noreferrer" className="text-purple-200 underline">Source</a>}</div>)}</div>
          <p className="text-xs text-slate-400">Created {formatDate(row.created_at)} · last contact {formatDate(row.last_outbound_at)} · last reply {formatDate(row.last_inbound_at)}</p>
          {row.drafts?.map((draft) => <div key={draft.id} className="mt-3 rounded-lg bg-white/5 p-3"><p className="text-sm">{draft.subject} · {draft.status} · {formatDate(draft.created_at)}</p>
            {["draft", "review"].includes(draft.status) && <form action={reviewSalesCampaignOutreach} className="mt-2 space-y-3"><input type="hidden" name="id" value={campaign.id}/><input type="hidden" name="draft_id" value={draft.id}/>
              <label className="block">Subject<input required name="subject" defaultValue={draft.subject} maxLength={300} className={`${inputClass} mt-1 w-full`}/></label>
              <label className="block">Exact outreach message<textarea required name="body_text" defaultValue={draft.body_text} rows={8} maxLength={10000} className={`${inputClass} mt-1 w-full`}/></label>
              <OutreachEvidence evidence={draft.personalization_evidence}/><label className="block">Review notes<input name="notes" maxLength={1000} className={`${inputClass} mt-1 w-full`}/></label>
              <p className="text-xs text-slate-400">Approval permits contact with this verified business prospect. It does not claim interest or create an inbound lead. The message must include the configured business address, Teamtastic identity, and “reply no thanks”. Existing launch clearance and sending limits still apply.</p>
              <button name="decision" value="approve" className="rounded-lg bg-purple-600 px-4 py-2">Approve exact outreach</button> <button name="decision" value="reject" className="rounded-lg border border-white/20 px-4 py-2">Reject</button>
            </form>}
          </div>)}
          <div className="mt-3 flex flex-wrap gap-3"><Link href={`/office/prospects/${row.prospect_id}`} className="text-purple-200 underline">Open contact history</Link><Link href="/office#outreach" className="text-purple-200 underline">Review outreach</Link></div>
          {!blocked && !row.last_inbound_at && !row.last_outbound_at && row.email_status === "verified" && !row.drafts?.some((draft) => ["approved", "sending", "sent"].includes(draft.status)) && campaign.approved_at && <form action={draftPersonalizedOutreach} className="mt-3"><input type="hidden" name="id" value={campaign.id}/><input type="hidden" name="prospect_id" value={row.prospect_id}/><CampaignButton pendingLabel="Drafting…">Draft personalized outreach for review</CampaignButton></form>}
        </details>;
      })}</div>}
    </Card>
    <Card title="Review event evidence">
      <p className="mb-3 text-sm text-slate-400">Record a source you have checked against the selected company. Direct intent means an explicit request; company activity is context; seasonal timing does not prove interest.</p>
      {!companies.length ? <p>Add evidence when campaign companies appear.</p> : <form action={recordCampaignSignal} className="grid gap-3 md:grid-cols-2"><input type="hidden" name="id" value={campaign.id}/><input type="hidden" name="request_id" value={randomUUID()}/>
        <label>Company<select name="company_id" className={`${inputClass} mt-1 w-full`}>{companies.map((row) => <option key={row.company_id} value={row.company_id}>{row.company_name}</option>)}</select></label>
        <label>Evidence type<select name="intent_kind" className={`${inputClass} mt-1 w-full`}>{INTENT_KINDS.map((kind) => <option key={kind} value={kind}>{label(kind)}</option>)}</select></label>
        <label>Event<select name="event_type" className={`${inputClass} mt-1 w-full`}>{EVENT_TYPES.map((event) => <option key={event} value={event}>{label(event)}</option>)}</select></label>
        <label>Source URL<input required type="url" name="source_url" className={`${inputClass} mt-1 w-full`}/></label>
        <label>Observed (Eastern time)<input required type="datetime-local" name="observed_at" className={`${inputClass} mt-1 w-full`}/></label><label>Expires (Eastern time)<input required type="datetime-local" name="expires_at" className={`${inputClass} mt-1 w-full`}/></label>
        <label className="md:col-span-2">Supporting excerpt<textarea required minLength={20} maxLength={2000} name="evidence" rows={3} className={`${inputClass} mt-1 w-full`}/></label><CampaignButton pendingLabel="Saving…">Confirm company match and save evidence</CampaignButton>
      </form>}
    </Card>
    {summary && <Card title="Sales revenue and costs">
      <p>{summary.inquiries} inquiries · {summary.meetings} booked calls · {summary.paid_bookings} paid bookings · {money(summary.net_revenue_cents)} net collected revenue</p>
      <p className="mt-2">{summary.enrichment_attempts} enrichment attempts · {summary.has_recorded_costs ? `${money(summary.recorded_cost_cents)} recorded costs` : "Costs unknown; no actual costs recorded"}</p>
      <p className="mt-2 text-sm">Cost per qualified opportunity: {summary.has_recorded_costs && summary.qualified_opportunities ? money(summary.recorded_cost_cents / summary.qualified_opportunities) : "—"} · Cost per paid booking: {summary.has_recorded_costs && summary.paid_bookings ? money(summary.recorded_cost_cents / summary.paid_bookings) : "—"}</p>
      <p className="mt-3 text-xs text-slate-400">{result.data.attribution} Recorded costs may be incomplete. Paid bookings count distinct inquiries with a payment remaining after refunds; amounts cover USD receipts only.</p>
      <form action={recordCampaignCost} className="mt-4 grid gap-3 md:grid-cols-2"><input type="hidden" name="id" value={campaign.id}/><input type="hidden" name="request_id" value={randomUUID()}/>
        <label>Cost category<select name="category" className={`${inputClass} mt-1 w-full`}>{["enrichment", "ai", "email", "other"].map((kind) => <option key={kind} value={kind}>{label(kind)}</option>)}</select></label>
        <label>Actual cost in USD<input type="number" name="amount" required min="0" max="999999.99" step="0.01" className={`${inputClass} mt-1 w-full`}/></label>
        <label>Date<input type="date" name="incurred_on" required className={`${inputClass} mt-1 w-full`}/></label><label>Invoice or usage reference<input name="reference" required minLength={3} maxLength={300} className={`${inputClass} mt-1 w-full`}/></label><CampaignButton pendingLabel="Recording…">Record actual cost</CampaignButton>
      </form>
      {costs.map((cost) => <p key={cost.id} className="mt-2 text-sm text-slate-400">{cost.incurred_on} · {cost.category} · {money(cost.amount_cents)} · {cost.reference}</p>)}
      <Link href="/office/roi" className="mt-3 inline-block text-purple-200 underline">All lead-source results</Link>
    </Card>}
  </>;
}
