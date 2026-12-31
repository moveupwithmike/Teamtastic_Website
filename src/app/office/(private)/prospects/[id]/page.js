import Link from "next/link";
import { notFound } from "next/navigation";
import { getOfficeDb } from "@/lib/server/office-auth";
import { Card, formatDate, formatMoney, inputClass, buttonClass } from "../../../office-ui";
import { cancelHostedEvent, markEventNoShow } from "@/lib/server/office/deal-events";
import { computeCancellationPolicy } from "@/lib/cancellation-policy";
import { HOST_LANGUAGES } from "@/lib/host-languages";
import AskEddieActions from "./ask-eddie-actions";

function TimelineItem({ date, label, title, detail, tone = "purple" }) {
  const colors = { purple: "bg-purple-400", green: "bg-emerald-400", gold: "bg-amber-400", red: "bg-red-400", blue: "bg-sky-400" };
  return <li className="relative pl-7"><span className={`absolute left-0 top-2 h-3 w-3 rounded-full ${colors[tone]}`} /><p className="text-xs uppercase tracking-wide text-slate-500">{label} · {formatDate(date)}</p><p className="mt-1 font-semibold">{title}</p>{detail && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-400">{detail}</p>}</li>;
}

// Match the generated deal value even where the legacy column is absent.
function netDealValue(deal) {
  const expected = Math.round(Number(deal.expected_value ?? 0) * 100);
  const refunded = Math.round(Number(deal.amount_refunded ?? 0) * 100);
  return Math.max(0, expected - refunded) / 100;
}

function formatDuration(seconds) {
  const total = Math.max(0, Number(seconds || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  if (days) return `${days}d ${hours}h`;
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export default async function ProspectDetail({ params }) {
  const { id } = await params;
  const db = (await getOfficeDb()).db;
  const sales = await db.from("eddy_sales_prospects").select("*").eq("id", id).maybeSingle();
  if (sales.error) return <p role="alert">Contact details are unavailable.</p>;
  const research = sales.data ? null : await db.from("eddy_review_directory").select("*")
    .eq("id", id).eq("review_classification", "research_seed").maybeSingle();
  if (research?.error) return <p role="alert">Contact details are unavailable.</p>;
  const prospect = sales.data || research?.data;
  if (!prospect || prospect.status === "previous_inquiry") notFound();
  const [companyResult, leadsResult, messagesResult, bookingsResult, tasksResult, dealsResult, logsResult, draftsResult, proposalsResult] = await Promise.all([
    prospect.company_id ? db.from("companies").select("id,name,domain,industry,employee_count").eq("id", prospect.company_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    db.from("eddy_sales_leads").select("id,name,email,company,phone,lead_source,status,team_size,vibe,occasion,recommendation_key,preferred_event_date,alternate_event_date,event_timezone,preferred_time,budget_range,package_interest,decision_timeline,utm_source,utm_campaign,context,created_at").eq("prospect_id", id).order("created_at", { ascending: false }),
    db.from("eddy_sales_messages").select("id,direction,message_type,from_address,to_addresses,subject,body_text,status,classification,sent_at,received_at,created_at").eq("prospect_id", id).order("created_at", { ascending: false }),
    db.from("eddy_sales_bookings").select("id,name,email,company,starts_at,ends_at,status,zoom_join_url,source,created_at").eq("prospect_id", id).order("created_at", { ascending: false }),
    (research ? db.from("tasks").select("id,title,description,status,priority,due_at,source,created_at").eq("source", "manual_apollo_enrichment") : db.from("eddy_sales_tasks").select("id,title,description,status,priority,due_at,source,created_at")).eq("prospect_id", id).order("created_at", { ascending: false }),
    db.from("eddy_sales_deals").select("id,event_id,title,stage,outcome,expected_value,currency,next_action,next_action_due_at,decision_date,lost_reason,package_name,budget_amount,call_outcome,call_notes,cancelled_at,cancellation_reason,no_show,refund_status,amount_refunded,refund_eligible_percent,refund_eligible_amount,created_at,updated_at").eq("prospect_id", id).order("created_at", { ascending: false }),
    db.from("agent_log").select("id,agent_name,action,outcome,decision,error,created_at").eq("prospect_id", id).order("created_at", { ascending: false }).limit(100),
    db.from("eddy_sales_outreach_drafts").select("id,subject,body_text,status,approval_notes,created_at,updated_at").eq("prospect_id", id).order("created_at", { ascending: false }),
    db.from("eddy_sales_proposals").select("id,package_name,price,currency,expires_on,subject,status,sent_at,last_error,metadata,created_at").eq("prospect_id", id).order("created_at", { ascending: false }),
  ]);
  if ([leadsResult, messagesResult, bookingsResult, tasksResult, dealsResult, draftsResult, proposalsResult].some(result => result.error)) {
    return <p role="alert">Contact history is unavailable.</p>;
  }
  const deals = dealsResult.data || [];
  const dealIds = deals.map((d) => d.id);
  const [paymentsResult, stageHistoryResult] = dealIds.length ? await Promise.all([
    db.from("eddy_sales_payments").select("id,deal_id,amount,currency,payment_kind,paid_at").in("deal_id", dealIds),
    db.from("deal_stage_history").select("id,deal_id,from_stage,to_stage,entered_at,exited_at,duration_seconds,source").in("deal_id", dealIds).order("entered_at", { ascending: false }),
  ]) : [{ data: [] }, { data: [] }];
  const payments = paymentsResult.data || [];
  const stageHistory = stageHistoryResult.data || [];
  const eventIds = [...new Set(deals.map((d) => d.event_id).filter(Boolean))];
  const eventsResult = eventIds.length
    ? await db.from("events").select("id,scheduled_start_time,status").in("id", eventIds)
    : { data: [] };
  const eventsById = new Map((eventsResult.data || []).map((e) => [e.id, e]));
  const paymentsByDeal = new Map();
  for (const payment of payments) {
    const cents = Math.round(Number(payment.amount || 0) * 100);
    paymentsByDeal.set(payment.deal_id, (paymentsByDeal.get(payment.deal_id) || 0) + cents);
  }
  const TERMINAL_DEAL_STAGES = new Set(["cancelled", "closed_lost"]);
  const cancellableDeals = deals.filter((d) => !TERMINAL_DEAL_STAGES.has(d.stage) && paymentsByDeal.get(d.id) > 0);
  const dealNames = new Map(deals.map((deal) => [deal.id, deal.title]));
  const timeline = [
    ...(leadsResult.data || []).map((x) => ({ date: x.created_at, label: "Lead form", title: `${x.lead_source || "Website"} lead`, detail: [Object.hasOwn(HOST_LANGUAGES, x.context?.host_language) && `Host language: ${HOST_LANGUAGES[x.context.host_language]}`, x.team_size && `Team: ${x.team_size}`, x.preferred_event_date && `Date: ${x.preferred_event_date}`, x.alternate_event_date && `Alternate: ${x.alternate_event_date}`, x.event_timezone && `Zone: ${x.event_timezone}`, x.preferred_time && `Time: ${x.preferred_time}`, x.budget_range && `Budget: ${x.budget_range}`, x.package_interest && `Package: ${x.package_interest}`, x.decision_timeline && `Decision: ${x.decision_timeline}`, x.vibe && `Vibe: ${x.vibe}`, x.occasion && `Occasion: ${x.occasion}`, x.recommendation_key && `Recommendation: ${x.recommendation_key}`].filter(Boolean).join(" · "), tone: "blue" })),
    ...(messagesResult.data || []).map((x) => ({ date: x.received_at || x.sent_at || x.created_at, label: x.direction === "inbound" ? `Inbound email${x.classification ? ` — ${x.classification}` : ""}` : `Outbound email — ${x.status}`, title: x.subject || "No subject", detail: x.body_text, tone: x.direction === "inbound" ? "green" : "purple" })),
    ...(bookingsResult.data || []).map((x) => ({ date: x.starts_at, label: `Booking — ${x.status}`, title: `${formatDate(x.starts_at)} call`, detail: x.company, tone: "gold" })),
    ...(tasksResult.data || []).map((x) => ({ date: x.due_at || x.created_at, label: `Task — ${x.status}`, title: x.title, detail: x.description, tone: x.priority === "urgent" ? "red" : "gold" })),
    ...deals.map((x) => ({ date: x.updated_at, label: `Deal — ${x.stage.replaceAll("_", " ")}`, title: `${x.title} · ${formatMoney(x.expected_value, x.currency)}`, detail: [x.next_action, x.call_outcome && `Call: ${x.call_outcome}`, x.call_notes, x.refund_status !== "none" && `Refunded ${formatMoney(x.amount_refunded, x.currency)} (${x.refund_status}) · net revenue ${formatMoney(netDealValue(x), x.currency)}`, x.cancelled_at && `Cancelled: ${x.cancellation_reason || "no reason given"}${x.no_show ? " (no-show)" : ""}`].filter(Boolean).join("\n"), tone: x.outcome === "lost" || x.stage === "cancelled" ? "red" : "purple" })),
    ...payments.map((x) => ({ date: x.paid_at, label: "Payment", title: `${formatMoney(x.amount, x.currency)} ${x.payment_kind}`, detail: "Stripe payment matched to this deal", tone: "green" })),
    ...(draftsResult.data || []).map((x) => ({ date: x.updated_at, label: `Outreach draft — ${x.status}`, title: x.subject, detail: x.approval_notes, tone: "blue" })),
    ...(proposalsResult.data || []).map((x) => ({ date: x.sent_at || x.created_at, label: `Proposal — ${x.status}`, title: `${x.package_name} · ${formatMoney(x.price, x.currency)}`, detail: [x.subject, x.metadata?.template_version && `Template: ${x.metadata.template_version}`].filter(Boolean).join("\n"), tone: "gold" })),
    ...(logsResult.data || []).map((x) => ({ date: x.created_at, label: `${x.agent_name} — ${x.outcome}`, title: x.action, detail: x.error || x.decision?.reason, tone: ["failed", "blocked", "escalated"].includes(x.outcome) ? "red" : "purple" })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return <div className="space-y-6">
    <Link href="/office/prospects" className="text-sm text-purple-300">← Back to prospects</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-3xl font-bold">{prospect.full_name || prospect.email}</h2><p className="mt-1 text-slate-400">{prospect.email}{prospect.job_title ? ` · ${prospect.job_title}` : ""}</p></div><span className="rounded-full bg-purple-500/10 px-4 py-2 text-sm text-purple-300">{prospect.status.replaceAll("_", " ")} · score {prospect.score ?? "—"}</span></div>
    <Card title="Ask Eddie about this person">
      {!research && <AskEddieActions label={prospect.full_name || prospect.email} prospectId={prospect.id} openDeals={deals.filter((deal) => deal.outcome === "open").map(({ id: dealId, title }) => ({ id: dealId, title }))} />}
      <p className="mt-3 text-xs text-slate-500">Opens the Eddie panel with the question already asked. Anything that changes data still needs your confirmation there.</p>
    </Card>
    <div className="grid gap-5 lg:grid-cols-3">
      <Card title="Contact"><dl className="space-y-2 text-sm"><div><dt className="text-slate-500">Email</dt><dd>{prospect.email || "—"}</dd></div><div><dt className="text-slate-500">Phone</dt><dd>{prospect.phone || "—"}</dd></div><div><dt className="text-slate-500">Source</dt><dd>{prospect.source}</dd></div></dl></Card>
      <Card title="Company">
        {companyResult.error ? <p role="alert" className="text-sm text-amber-200">Company details could not be loaded. Reload this page to try again.</p>
          : !prospect.company_id ? <p className="text-sm text-slate-400">No company is linked to this contact.</p>
          : !companyResult.data ? <p className="text-sm text-slate-400">No company details are available for this contact.</p>
          : <dl className="space-y-2 text-sm">
            <div><dt className="text-slate-500">Name</dt><dd>{companyResult.data.name || "—"}</dd></div>
            <div><dt className="text-slate-500">Domain</dt><dd>{companyResult.data.domain || "—"}</dd></div>
            <div><dt className="text-slate-500">Size</dt><dd>{companyResult.data.employee_count > 0 ? `${companyResult.data.employee_count.toLocaleString()} employees` : "—"}</dd></div>
          </dl>}
      </Card>
      <Card title="Open work"><p className="text-3xl font-bold">{(tasksResult.data || []).filter((t) => ["open", "in_progress"].includes(t.status)).length}</p><p className="text-sm text-slate-400">open tasks</p><p className="mt-3 text-3xl font-bold">{deals.filter((d) => d.outcome === "open").length}</p><p className="text-sm text-slate-400">open deals</p></Card>
    </div>
    <Card title="Stage history" count={stageHistory.length}>
      {!stageHistory.length ? <p className="text-slate-400">No deal stage transitions have been recorded.</p> : (
        <ol className="space-y-4">
          {stageHistory.map((entry) => {
            return <li key={entry.id} className="rounded-xl bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-semibold">{entry.from_stage ? entry.from_stage.replaceAll("_", " ") : "created"} → {entry.to_stage.replaceAll("_", " ")}</p><p className="mt-1 text-sm text-slate-400">{dealNames.get(entry.deal_id) || "Deal"} · {entry.source.replaceAll("_", " ")}</p></div>
                <span className="text-sm text-purple-300">{entry.duration_seconds == null ? "Current stage" : `${formatDuration(entry.duration_seconds)} in stage`}</span>
              </div>
              <p className="mt-2 text-xs text-slate-500">{formatDate(entry.entered_at)}{entry.exited_at ? ` → ${formatDate(entry.exited_at)}` : " → current"}</p>
            </li>;
          })}
        </ol>
      )}
    </Card>
    <Card title="Hosted event cancellation" count={cancellableDeals.length}>
      {!cancellableDeals.length
        ? <p className="text-slate-400">No paid, active deals to cancel or mark no-show for.</p>
        : <div className="space-y-4">
          {cancellableDeals.map((deal) => {
            const event = deal.event_id ? eventsById.get(deal.event_id) : null;
            const paidCents = paymentsByDeal.get(deal.id) || 0;
            const preview = event?.scheduled_start_time
              ? computeCancellationPolicy({ eventStartsAt: event.scheduled_start_time })
              : null;
            const previewAmount = preview ? Math.round((paidCents * preview.refundPercent) / 100) / 100 : null;
            return <div key={deal.id} className="rounded-xl bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{deal.title} · paid {formatMoney(paidCents / 100, deal.currency)}</p>
                <span className="rounded-full bg-purple-500/10 px-3 py-1 text-xs text-purple-300">{deal.stage.replaceAll("_", " ")}</span>
              </div>
              {event?.scheduled_start_time
                ? <p className="mt-1 text-sm text-slate-400">
                    Event scheduled {formatDate(event.scheduled_start_time)}. Cancelling right now is eligible for
                    {" "}<strong>{preview.refundPercent}% ({formatMoney(previewAmount, deal.currency)})</strong> under
                    the standard policy — recalculated at the moment you submit, not this page load.
                  </p>
                : <p className="mt-1 text-sm text-slate-400">No linked event date yet — cancelling records 0% eligibility until a date is confirmed.</p>}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <form action={cancelHostedEvent} className="space-y-2">
                  <input type="hidden" name="deal_id" value={deal.id} />
                  <input type="hidden" name="prospect_id" value={id} />
                  <label className="block text-sm">Cancellation reason<textarea name="reason" required rows={2} className={inputClass} placeholder="Client rescheduling internally, budget cut, etc." /></label>
                  <button className={`${buttonClass} bg-red-600 hover:bg-red-500`}>Cancel event — establish refund eligibility</button>
                  <p className="text-xs text-slate-500">This does not call Stripe. It creates an urgent task with the exact refund amount for you to issue manually.</p>
                </form>
                <form action={markEventNoShow} className="space-y-2">
                  <input type="hidden" name="deal_id" value={deal.id} />
                  <input type="hidden" name="prospect_id" value={id} />
                  <label className="block text-sm">No-show notes (optional)<textarea name="reason" rows={2} className={inputClass} placeholder="Customer did not join at the scheduled time." /></label>
                  <button className="rounded-lg border border-amber-400/30 px-4 py-2 text-sm text-amber-300 hover:bg-amber-500/10">Mark no-show (0% refund)</button>
                  <p className="text-xs text-slate-500">Only use this after the event start time has passed with no customer.</p>
                </form>
              </div>
            </div>;
          })}
        </div>}
    </Card>
    <Card title="Complete timeline" count={timeline.length}>{!timeline.length ? <p className="text-slate-400">No activity has been recorded yet.</p> : <ol className="relative space-y-6 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-white/10">{timeline.map((item, index) => <TimelineItem key={`${item.label}-${item.date}-${index}`} {...item} />)}</ol>}</Card>
  </div>;
}
