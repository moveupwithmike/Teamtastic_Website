import "server-only";
import { createHash } from "node:crypto";
import { capacity, freshClosingSnapshot } from "./closing-review";

const hash=value=>createHash("sha256").update(value).digest("hex");
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const sameTime=(a,b)=>typeof a==="string" && typeof b==="string" && Date.parse(a)===Date.parse(b);
const amount=cents=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);

export function quoteText(pkg,when,minutes,total,due,kind,expiry,url) {
  const terms=kind==="deposit"
    ? "Deposit · "+amount(due)+". Remaining after deposit · "+amount(total-due)+"."
    : "Full payment · "+amount(total)+".";
  return ["Hello,","Proposed event · "+pkg+" · "+when+" · "+minutes+" minutes.",
    "Final confirmation is still required.","Quoted total · "+amount(total)+" USD. "+terms,
    "Quote valid through "+expiry+" UTC.",url,"Michael · Teamtastic"].join("\n\n");
}

// Bind the existing Office builder to one exact event. Never select a prospect's latest deal.
export async function draftScope(db,user,deal,duration) {
  try {
    if (!process.env.EDDY_CLOSING_OWNER_ID || user.id!==process.env.EDDY_CLOSING_OWNER_ID ||
        user.is_anonymous || !Number.isInteger(duration) || duration<30 || duration>240) return null;
    const {data,error}=await db.rpc("get_eddy_closing_review",{},{get:true});
    const matches=data?.items?.filter(x=>x.deal===deal.id);
    if (error || data?.version!==1 || matches?.length!==1 || data.mailboxCurrent!==true ||
        data.items.length!==data.expected || data.expected>200 ||
        !freshClosingSnapshot(data.asOf)) return null;
    const [row]=matches;
    if (row.status!=="open" || row.classification!=="production" || row.prospect!==deal.prospect_id ||
        row.offer!==null || row.payments.length ||
        [row.identityConflict,row.paymentConflict,row.ambiguous,row.openReply,row.deliveryUncertain].some(x=>x!==false)) return null;
    const scoped={...row,event:{...row.event,duration}};
    const window=capacity(scoped,Date.now());
    if (!window) return null;
    const {data:h,error:holdError}=await db.from("event_capacity_holds").select("id,host_id,starts_at,ends_at,status,expires_at")
      .eq("lead_id",row.lead).eq("deal_id",deal.id).eq("prospect_id",row.prospect).eq("event_id",row.event.id)
      .eq("status",window.status).or("expires_at.is.null,expires_at.gt."+new Date().toISOString()).maybeSingle();
    if (holdError || !freshClosingSnapshot(data.asOf) || !capacity(scoped,Date.now()) ||
        h?.status!==row.hold.status || !(h.expires_at===null && row.hold.until===null || sameTime(h.expires_at,row.hold.until)) ||
        !uuid.test(h?.id) || !uuid.test(h.host_id) || !sameTime(h.starts_at,row.event.start) ||
        Date.parse(h.ends_at)-Date.parse(h.starts_at)!==duration*60000) return null;
    return {lead:row.lead,when:window.when,inputs:{event_id:row.event.id,hold_id:h.id,host_id:h.host_id,
      starts_at:row.event.start,duration_minutes:duration,event_timezone:row.event.zone}};
  } catch { return null; }
}

function validLink(link,tokenHash) {
  const url=new URL(link);
  const origin=new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://www.teamtastic.events").origin;
  const token=url.searchParams.get("token");
  return url.protocol==="https:" && url.origin===origin && /^[a-zA-Z0-9_-]{32,128}$/.test(token) &&
    link===origin+"/api/stripe/proposal-checkout?token="+token && hash(token)===tokenHash;
}

// Re-read the restricted reporting snapshot at the point of use. Never call a provider here.
async function scope(db, p, r) {
  const input=r?.pricing_inputs;
  if (![p.id,p.deal_id,p.prospect_id,r?.id,r?.lead_id,input?.event_id,input?.hold_id,input?.host_id].every(x=>uuid.test(x)) ||
      r.deal_id!==p.deal_id || r.proposal_id!==p.id || !["active","checkout_created"].includes(r.status) ||
      !validLink(p.deposit_url,r.public_token_hash) || !p.recipient_email?.trim() ||
      !p.package_name?.trim() || !r.pricing_version?.trim() || p.package_name!==input.package_name ||
      !sameTime(r.expires_at,p.expires_on+"T23:59:59.999Z") ||
      r.currency!=="usd" || p.currency?.toLowerCase()!=="usd" ||
      !Number.isSafeInteger(r.quoted_total_cents) || !Number.isSafeInteger(r.amount_due_now_cents) ||
      r.amount_due_now_cents<=0 || Number(p.price)!==r.quoted_total_cents/100 ||
      !(r.payment_kind==="deposit" && r.amount_due_now_cents<r.quoted_total_cents ||
        r.payment_kind==="full_payment" && r.amount_due_now_cents===r.quoted_total_cents)) return null;
  const [report,hold]=await Promise.all([
    db.rpc("get_eddy_closing_review",{},{get:true}),
    db.from("event_capacity_holds").select("host_id,starts_at,ends_at,status,expires_at")
      .eq("id",input.hold_id).eq("lead_id",r.lead_id).eq("deal_id",p.deal_id)
      .eq("event_id",input.event_id).eq("prospect_id",p.prospect_id).maybeSingle(),
  ]);
  const data=report.data, h=hold.data, now=Date.now();
  if (hold.error || report.error || !h || h.host_id!==input.host_id ||
      data?.version!==1 || data.mailboxCurrent!==true || !Array.isArray(data.items) ||
      !freshClosingSnapshot(data.asOf,now) || data.items.length!==data.expected || data.expected>200 ||
      !(Date.parse(r.expires_at)>now)) return null;
  const candidates=data.items.filter(item=>item.deal===p.deal_id);
  if (candidates.length!==1) return null;
  const [row]=candidates, q=row.offer;
  if (row.status!=="open" || row.classification!=="production" || row.prospect!==p.prospect_id ||
      row.lead!==r.lead_id || row.event?.id!==input.event_id || !capacity(row,now) ||
      row.event.duration!==input.duration_minutes || row.event.zone!==input.event_timezone ||
      !sameTime(row.event.start,input.starts_at) || !sameTime(h.starts_at,row.event.start) ||
      Date.parse(h.ends_at)-Date.parse(h.starts_at)!==input.duration_minutes*60000 ||
      h.status!==row.hold.status || !(h.expires_at===null && row.hold.until===null || sameTime(h.expires_at,row.hold.until)) ||
      [row.identityConflict,row.paymentConflict,row.ambiguous,row.openReply,row.deliveryUncertain].some(x=>x!==false) ||
      !Array.isArray(row.payments) || row.payments.length ||
      q?.id!==p.id || q.deal!==p.deal_id || q.state!==p.status || q.revision!==row.expectedRevision ||
      !sameTime(q.revision,p.updated_at) || !(Date.parse(q.revision)<=now) ||
      q.expires!==p.expires_on || q.packageName!==p.package_name ||
      q.currency!==r.currency || q.kind!==r.payment_kind || q.totalCents!==r.quoted_total_cents ||
      q.dueCents!==r.amount_due_now_cents) return null;
  const window=capacity(row,now);
  if (!window || p.subject!=="Your Teamtastic "+p.package_name+" proposal" ||
      p.body_text!==quoteText(p.package_name,window.when,window.minutes,r.quoted_total_cents,
        r.amount_due_now_cents,r.payment_kind,p.expires_on,p.deposit_url)) return null;
  // Status, send timestamps and checkout session ID legitimately change after approval.
  const digest=hash(JSON.stringify([p.id,p.deal_id,p.prospect_id,p.recipient_email,p.subject,p.body_text,
    p.expires_on,p.package_name,r.id,r.lead_id,r.public_token_hash,r.pricing_version,r.payment_kind,
    r.quoted_total_cents,r.amount_due_now_cents,r.currency,r.expires_at,input.event_id,input.hold_id,
    input.host_id,input.starts_at,input.duration_minutes,input.event_timezone,row.event.guests,h.status,h.expires_at]));
  return {digest,q};
}

export async function approvalEvidence(db,user,p,revision,subject,body) {
  try {
    if (!process.env.EDDY_CLOSING_OWNER_ID || user?.id!==process.env.EDDY_CLOSING_OWNER_ID ||
        !user.email?.trim() || user.is_anonymous || p.status!=="draft" || !revision || p.updated_at!==revision ||
        p.provider_message_id || p.send_attempted_at || p.subject!==subject || p.body_text!==body ||
        !body.includes(p.deposit_url) || /https?:\/\//i.test(subject) ||
        (body.match(/https?:\/\/\S+/gi) || []).some(link=>link!==p.deposit_url)) return null;
    const {data:r,error}=await db.from("payment_requests").select("*").eq("proposal_id",p.id).maybeSingle();
    if (error || r?.status!=="active" || r.stripe_checkout_session_id ||
        (r.payment_kind==="full_payment" && /\bdeposit\b/i.test(subject+" "+body)) ||
        (r.payment_kind==="deposit" && !/\bdeposit\b/i.test(body))) return null;
    const checked=await scope(db,p,r);
    if (!checked) return null;
    return {version:1,owner:user.id,approver:user.email.trim().toLowerCase(),digest:checked.digest};
  } catch { return null; }
}

export async function checkoutEvidence(db,p,r) {
  try {
    const saved=p.metadata?.closing_approval;
    if ((r.status==="checkout_created")!==Boolean(r.stripe_checkout_session_id)) return false;
    if (saved?.version!==1 || !saved.owner || saved.owner!==process.env.EDDY_CLOSING_OWNER_ID ||
        !saved.approver || saved.approver!==p.approved_by?.trim().toLowerCase() ||
        p.status!=="sent" || !p.provider_message_id) return false;
    const checked=await scope(db,p,r);
    return checked?.q.priceApproved===true && checked.q.approver===saved.approver &&
      checked.q.requestValid===true && checked.digest===saved.digest;
  } catch { return false; }
}
