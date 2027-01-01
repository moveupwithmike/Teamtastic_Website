import "server-only";
import { previewHandle } from "./retention-preview";
import { dateInTimeZone } from "../booking-time";
import { loadRetentionTiming } from "./retention-timing";

const office = "America/New_York";

function verify(ok) {
  if (!ok) throw new Error("Incomplete calendar evidence");
}

// Keep URLs bounded even at the timing RPC's 500-row limit. All identifiers
// come from the gated snapshot or verified database joins, never the URL.
async function byId(db, table, fields, ids) {
  const result = new Map();
  const unique = [...new Set(ids)];
  for (let start = 0; start < unique.length; start += 40) {
    const batch = unique.slice(start, start + 40);
    const { data, error } = await db.from(table).select(fields).in("id", batch);
    verify(!error && Array.isArray(data) && data.length === batch.length);
    for (const row of data) {
      verify(batch.includes(row.id) && !result.has(row.id));
      result.set(row.id, row);
    }
  }
  return result;
}

function label(value) {
  verify(value == null || typeof value === "string");
  return value?.trim().slice(0, 100) || null;
}

// The sales brief also excludes a latest out-of-office reply. Retain that
// check when calendar reviews replace its older cooldown list. Fetch only
// classification and matching keys, never subjects or message bodies.
async function briefHolds(db, people, asOf) {
  const held = new Set();
  const seen = new Set();
  for (let i = 0; i < people.length; i += 40) {
    const batch = people.slice(i, i + 40);
    const { data, count, error } = await db.from("eddy_sales_messages")
      .select("prospect_id,classification", { count: "exact" }).in("prospect_id", batch)
      .eq("direction", "inbound").lte("received_at", asOf)
      .order("received_at", { ascending: false }).order("id");
    verify(!error && Array.isArray(data) && data.length === count);
    for (const message of data) {
      verify(batch.includes(message.prospect_id) && (message.classification === null || typeof message.classification === "string"));
      if (seen.has(message.prospect_id)) continue;
      seen.add(message.prospect_id);
      if (["out_of_office", "not_now", "not_interested", "unsubscribe", "complaint", "legal"].includes(message.classification)) {
        held.add(message.prospect_id);
      }
    }
  }
  return held;
}

// Resolve the exact eligibility or closed-loss ID. The older dashboard's first
// 50 cards cannot reliably identify a window by date or company.
async function salesLabels(db, rows, briefAsOf) {
  const customers = rows.filter(row => row.kind === "customer");
  const bookings = await byId(db, "rebooking_eligibilities",
    "id,completed_deal_id,status,eligible_at,eddy_review_ready_at", customers.map(row => row.id));
  const dealIds = rows.map(row => {
    if (row.kind === "lost") return row.id;
    const record = bookings.get(row.id);
    verify(record?.status === "pending" && record.completed_deal_id);
    const stamp = row.state === "review" ? record.eddy_review_ready_at : record.eligible_at;
    verify(Date.parse(stamp) === Date.parse(row.reviewAt));
    return record.completed_deal_id;
  });
  const deals = await byId(db, "eddy_sales_deals", "id,prospect_id,outcome,stage,package_name", dealIds);
  const people = rows.map((row, index) => {
    const deal = deals.get(dealIds[index]);
    verify(deal.prospect_id && (row.kind === "customer" ? deal.outcome === "won"
      : deal.outcome === "lost" && deal.stage === "closed_lost"));
    return deal.prospect_id;
  });
  verify(new Set(people).size === people.length);
  const held = briefAsOf ? await briefHolds(db, people, briefAsOf) : new Set();
  const prospects = await byId(db, "eddy_sales_prospects", "id,full_name,company_id", people.filter(id => !held.has(id)));
  const companies = await byId(db, "companies", "id,name",
    [...prospects.values()].map(person => person.company_id).filter(Boolean));
  return rows.map((row, i) => {
    if (held.has(people[i])) return null;
    const person = prospects.get(people[i]);
    return {
      prospect: person.id, person: label(person.full_name), company: label(companies.get(person.company_id)?.name),
      interest: label(deals.get(dealIds[i]).package_name),
    };
  });
}

function omissions(rows) {
  const counts = new Map();
  for (const row of rows) {
    if (row.state === "held" || row.state === "insufficient") {
      counts.set(row.reason, (counts.get(row.reason) ?? 0) + 1);
    }
  }
  return Array.from(counts, ([reason, total]) => ({ reason, total }));
}

function ordered(entries) {
  return entries.sort((a, b) => a.day.localeCompare(b.day) || (a.company || a.person || "").localeCompare(b.company || b.person || ""));
}

async function archiveCalendar(db, archive, count) {
  if (count === undefined) return undefined;
  if (!archive || count !== archive.length) return null;
  try {
    const clues = archive.filter(row => row.state === "context");
    const people = await byId(db, "prospects", "id,full_name,status", clues.map(row => row.id));
    const entries = clues.map(row => {
      const person = people.get(row.id);
      verify(person.status === "previous_inquiry");
      return { day: row.planning.from, person: label(person.full_name), kind: "archive",
        planning: row.planning, confidence: row.confidence, explanation: row.explanation };
    });
    return { entries: ordered(entries), excluded: omissions(archive) };
  } catch {
    return null;
  }
}

// Use civil days for the horizon, retaining the exact instant for today's wait.
function horizon(day, today, waiting) {
  const delta = (Date.parse(day) - Date.parse(today)) / 86400000;
  if (delta <= 0 && !waiting) return 0;
  return delta <= 30 ? 1 : delta <= 60 ? 2 : delta <= 90 ? 3 : 4;
}

export async function loadOpportunityCalendar(officeContext, archiveCount, { forBrief = false } = {}) {
  const timing = await loadRetentionTiming(officeContext);
  if (!timing) return null;
  if (!timing.ready) return { ready: false };
  try {
    const today = dateInTimeZone(new Date(timing.asOf), office);
    const rows = timing.rows.filter(row => row.state === "review" || row.state === "waiting");
    const labels = await salesLabels(officeContext.db, rows, forBrief ? timing.asOf : null);
    const counts = [0, 0, 0, 0, 0];
    const entries = rows.flatMap((row, index) => {
      if (!labels[index]) return [];
      // One entry per opportunity. Keep the generic review and anniversary as
      // details when a more specific planning window is available.
      const day = row.planning?.from ?? dateInTimeZone(new Date(row.reviewAt), office);
      const band = horizon(day, today, row.state === "waiting");
      counts[band]++;
      const { person, company, interest } = labels[index];
      const preview = band === 0 && previewHandle(officeContext.user, row, labels[index], timing.asOf);
      return [{ person, company, interest, ...(preview ? { preview } : {}), day, band, kind: row.kind, state: row.state, reviewAt: row.reviewAt,
        date: row.date, anniversary: row.anniversary, leadDays: row.leadDays, planning: row.planning,
        confidence: row.confidence, explanation: row.explanation }];
    });
    // The owner-only archive was validated by loadRetentionTiming. A brief
    // needs just a count and must never resolve an archived person's name.
    if (forBrief) {
      const clues = timing.archive === undefined ? undefined :
        timing.archive === null ? null : timing.archive.filter(row => row.state === "context").length;
      return { ready: true, today, entries: ordered(entries), counts, clues };
    }
    const archive = await archiveCalendar(officeContext.db, timing.archive, archiveCount);
    return { ready: true, today, entries: ordered(entries), counts, excluded: omissions(timing.rows), archive };
  } catch {
    return { ready: false };
  }
}
