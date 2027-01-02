import "server-only";
import { attachAgreementReview } from "./closing-agreement";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const states = new Set(["draft","approved","sent","sending","reconcile_required","expired","rejected","failed","send_failed"]);
const priority = ["reconcile_payment","reconcile_delivery","identity_conflict","review_reply","verify_inbox",
  "refresh_revision","verify_amount","expired","decision_overdue","expires_today","decision_today",
  "verify_capacity","verify_price","prepare_quote","awaiting_decision","approved","deposit_received","paid"];
const money = cents => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);

export function canSeeClosing(user) {
  const owner = process.env.EDDY_CLOSING_OWNER_ID;
  return process.env.EDDY_CLOSING_ENABLED === "true" && Boolean(owner?.trim()) &&
    user?.id === owner && user.is_anonymous !== true;
}

function check(ok) {
  if (!ok) throw Error("Unverified closing snapshot");
}
function clean(value, max=120) {
  if (typeof value !== "string" || value.length > max ||
      /[\u0000-\u001f@<>:/\\]|www\.|\b\w+\.\w{2,}\b|(?:\d[\s().-]*){7}|\b[a-z0-9_-]{28,}\b/i.test(value)) return null;
  return value.trim().replace(/\s+/g," ") || null;
}
function civil(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0,10) === value;
}
function instant(value) {
  if (typeof value !== "string" || !civil(value.slice(0,10)) ||
      !/T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value.slice(10))) return NaN;
  return Date.parse(value);
}
export function freshClosingSnapshot(value, now = Date.now()) {
  const stamp = instant(value);
  return stamp <= now && now - stamp < 60000;
}
function positive(n) { return Number.isSafeInteger(n) && n > 0; }

function reconcile(payments,offer) {
  const seen = new Map();
  let sum = 0;
  for (const p of payments) {
    if (!p.receipt || p.state !== "paid" || p.currency !== "usd" || !positive(p.amountCents) ||
        !["deposit","balance","full_payment"].includes(p.kind)) return null;
    const previous = seen.get(p.receipt);
    if (previous && (previous.amountCents !== p.amountCents || previous.kind !== p.kind)) return null;
    if (!previous) {
      seen.set(p.receipt,p);
      sum += p.amountCents;
    }
  }
  if (!Number.isSafeInteger(sum) || !sum) return sum===0 ? 0 : null;
  const records = [...seen.values()];
  if (records.length===1 && records[0].kind==="full_payment") {
    return offer?.kind==="full_payment" && sum===offer.totalCents && sum===offer.dueCents ? sum : null;
  }
  const deposit=records.find(p=>p.kind==="deposit");
  if (!deposit || deposit.amountCents>=offer?.totalCents || records.length>2) return null;
  if (records.length===1) return sum;
  const balance=records.find(p=>p.kind==="balance");
  if (!balance || sum!==offer?.totalCents ||
      !(offer.kind==="deposit" && deposit.amountCents===offer.dueCents ||
        offer.kind==="balance" && balance.amountCents===offer.dueCents)) return null;
  return sum;
}

export function capacity(row, now) {
  const {event,hold} = row;
  if (!uuid.test(row.lead) || !uuid.test(event?.id) || hold?.event !== event.id ||
      !(instant(event.start)>now) || instant(event.start)!==instant(hold.start) ||
      !positive(event.duration) || event.duration<30 || event.duration>240 || event.duration!==hold.duration ||
      !["confirmed","tentative"].includes(hold.status) ||
      !(hold.status==="confirmed" && hold.until===null || instant(hold.until)>now) ||
      typeof event.zone !== "string" || !/^(?:UTC|[A-Za-z_]+\/[A-Za-z_/-]+)$/.test(event.zone)) return null;
  try {
    const local = new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:event.zone});
    return { when:local.format(new Date(event.start))+" ("+event.zone+")", minutes:event.duration,
      status:hold.status, until:hold.until ? local.format(new Date(hold.until))+" ("+event.zone+")" : null,
      guests: positive(event.guests) ? event.guests : null };
  } catch { return null; }
}

// This formatter is deliberately independent of proposal creation and payment actions.
function formatPreview(first, company, scope, offer, window) {
  const total = money(offer.totalCents);
  return [
    "Hi " + first + ",",
    "Here’s the plan for " + (company || "your team") + ". The " + scope + " experience runs for " +
      window.minutes + " minutes" + (window.guests ? " for " + window.guests + " guests." : "."),
    "Proposed start · " + window.when + ". Capacity hold · " + window.status +
      (window.until ? " through " + window.until : "") + ". The event still needs final confirmation.",
    offer.kind === "deposit" ? "Quoted total · " + total + ". Deposit · " + money(offer.dueCents) +
      ". Remaining after the deposit · " + money(offer.totalCents-offer.dueCents) + "."
      : "Quoted total · " + total + ", payable in full.",
    "Quote valid through " + offer.expires + " UTC. Please let me know what you’d like to adjust.",
    "Michael · Teamtastic",
  ].join("\n\n");
}

function assess(row, snapshot, user, previews) {
  const q = row.offer;
  const first = clean(row.first,60), company = clean(row.company), scope = clean(q?.packageName);
  const base = { first, company, scope, history:row.history.map(h=>({state:h.state,at:h.at})),
    versions:q?.versions || 0, state:q?.state || null, expires:q?.expires || null, decision:q?.decision || null,
    deadline:[q?.expires,q?.decision].filter(Boolean).sort()[0] || null };
  const hold = queue => ({...base,queue,preview:null});
  if (row.identityConflict || (q && q.deal !== row.deal)) return { ...hold("identity_conflict"),
    first:null,company:null,scope:null,history:[] };
  const paid = reconcile(row.payments,q);
  if (row.paymentConflict || paid === null || (row.status==="won" && !paid)) return hold("reconcile_payment");
  if (row.deliveryUncertain || ["sending","failed","reconcile_required","send_failed"].includes(q?.state)) {
    return hold("reconcile_delivery");
  }
  if (row.ambiguous || (q && q.revision!==row.expectedRevision)) return hold("refresh_revision");
  if (paid) {
    if (!q || !positive(q.totalCents) || q.currency!=="usd" || paid>q.totalCents ||
        (paid===q.totalCents && row.payments.every(p=>p.kind==="deposit")) ||
        (paid<q.totalCents && (q.kind!=="deposit" || paid!==q.dueCents || row.payments.some(p=>p.kind!=="deposit")))) {
      return hold("reconcile_payment");
    }
    return { ...hold(paid===q.totalCents ? "paid" : "deposit_received"), paid:money(paid),
      total:money(q.totalCents),remaining:money(q.totalCents-paid),window:capacity(row,Date.now()) };
  }
  if (row.openReply) return hold("review_reply");
  if (!snapshot.mailboxCurrent) return hold("verify_inbox");
  if (!q || q.state==="rejected") return hold("prepare_quote");
  const today = new Date(Date.now()).toISOString().slice(0,10);
  if (q.state==="expired" || q.expires<today) return hold("expired");
  if (q.state==="sent" && q.decision && q.decision<today) return hold("decision_overdue");
  if (!["approved","sent"].includes(q.state) || !first || !scope || q.priceApproved !== true ||
      !user.email?.trim() || q.approver!==user.email.trim().toLowerCase()) return hold("verify_price");
  if (q.requestValid !== true || q.currency!=="usd" || !positive(q.totalCents) || !positive(q.dueCents) ||
      !(q.kind==="deposit" && q.dueCents<q.totalCents || q.kind==="full_payment" && q.dueCents===q.totalCents)) {
    return hold("verify_amount");
  }
  const window = capacity(row,Math.max(Date.now(),instant(snapshot.asOf)));
  if (!window) return hold("verify_capacity");
  const queue = q.state==="approved" ? "approved" : q.expires===today ? "expires_today" :
    q.decision===today ? "decision_today" : "awaiting_decision";
  return { ...base,queue,window,total:money(q.totalCents),due:money(q.dueCents),kind:q.kind,
    preview:previews ? formatPreview(first,company,scope,q,window) : null };
}

function read(snapshot,user,previews,targets) {
  const now = instant(snapshot?.asOf);
  check(snapshot?.version===1 && freshClosingSnapshot(snapshot.asOf) && typeof snapshot.mailboxCurrent==="boolean");
  check(Array.isArray(snapshot.items) && snapshot.expected===snapshot.items.length && snapshot.expected<=200);
  const seen = new Set(), offers = new Set(), receipts = new Map(), cards = [];
  for (const row of snapshot.items) {
    check(uuid.test(row.deal) && uuid.test(row.prospect) && !seen.has(row.deal));
    seen.add(row.deal);
    if (row.classification!=="production" || !["open","won"].includes(row.status)) continue;
    for (const flag of ["deliveryUncertain","openReply","paymentConflict","identityConflict","ambiguous"]) {
      check(typeof row[flag]==="boolean");
    }
    check(Array.isArray(row.history) && row.history.length<=5 && row.history.every(h=>states.has(h.state) && instant(h.at)<=now));
    check(Array.isArray(row.payments) && row.payments.length<=100);
    for (const p of row.payments) {
      check(uuid.test(p.receipt) && (!receipts.has(p.receipt) || receipts.get(p.receipt)===row.deal));
      receipts.set(p.receipt,row.deal);
    }
    const q=row.offer;
    if (q!==null) {
      check(uuid.test(q.id) && !offers.has(q.id) && states.has(q.state) && instant(q.revision)<=now &&
        positive(q.versions) && row.history.length===Math.min(5,q.versions-1) &&
        civil(q.expires) && (q.decision===null || civil(q.decision)));
      offers.add(q.id);
    }
    const card=assess(row,snapshot,user,previews);
    cards.push(card);
    if (targets && q && !["identity_conflict","refresh_revision"].includes(card.queue)) {
      targets.push({card,offer:q,row});
    }
  }
  cards.sort((a,b)=>priority.indexOf(a.queue)-priority.indexOf(b.queue) ||
    (a.deadline || "9999").localeCompare(b.deadline || "9999"));
  return {ready:true,asOf:snapshot.asOf,mailboxCurrent:snapshot.mailboxCurrent,cards};
}

export async function loadClosingReview({db,user}) {
  if (!canSeeClosing(user)) return null;
  try {
    const {data,error}=await db.rpc("get_eddy_closing_review",{},{get:true});
    check(!error);
    const previews=process.env.EDDY_CLOSING_PREVIEWS_ENABLED==="true" &&
      process.env.EDDY_CLOSING_PREVIEW_TEMPLATE==="teamtastic-review-v1";
    const targets=process.env.EDDY_CLOSING_AGREEMENTS_ENABLED==="true" ? [] : null;
    const result=read(data,user,previews,targets);
    if (targets) {
      await attachAgreementReview(db,user,targets);
      // The optional agreement read may outlast the snapshot, quote or hold.
      const checkedAt=Date.now();
      check(freshClosingSnapshot(data.asOf,checkedAt));
      const today=new Date(checkedAt).toISOString().slice(0,10);
      for (const {card,offer,row} of targets) {
        if (card.window) check(capacity(row,checkedAt));
        if (card.preview) check(offer.expires>=today);
      }
    }
    return result;
  } catch {
    return {ready:false};
  }
}
