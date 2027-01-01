import "server-only";
import { dateInTimeZone, validBookingDate, validTimeZone } from "../booking-time";
import { hostedOwner } from "./hosted-review";
import { loadPreviousInquiries } from "./previous-inquiries";
import { canSeeRetention } from "./retention";

// All windows are for internal review. Calendar arithmetic uses civil dates,
// while the eligibility floor and processor stamp remain absolute instants.
const office = "America/New_York";
const day = 86400000;
const windows = {
  holiday: [120, 90], largeHoliday: [150, 120], reunion: [180, 120],
  appreciation: [90, 60], annual: [120, 90], retreat: [150, 90],
  quarterly: [45, 30],
};

function check(ok) {
  if (!ok) throw new Error("Incomplete timing evidence");
}

function zone(value) {
  return typeof value === "string" && /^(UTC|[A-Za-z_]+\/[A-Za-z0-9_+/-]+)$/.test(value) && validTimeZone(value);
}

function instant(value) {
  check(typeof value === "string" && validBookingDate(value.slice(0, 10)) &&
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(value));
  const ms = Date.parse(value);
  check(Number.isFinite(ms));
  return ms;
}

function dateAfter(date, days) {
  return new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);
}

// Always project from the original date, so Feb 29 and month ends recover.
function advance(date, months) {
  const [year, month, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + months, 0));
  last.setUTCDate(Math.min(d, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

function nextWindow(date, rule, today, earliest = date) {
  const floor = earliest > today ? earliest : today;
  const [early, late] = windows[rule];
  const interval = rule === "quarterly" ? 3 : 12;
  const elapsed = (Number(floor.slice(0, 4)) - Number(date.slice(0, 4))) * 12;
  for (let months = Math.max(interval, elapsed - 12); months <= elapsed + 24; months += interval) {
    const expected = advance(date, months);
    const through = dateAfter(expected, -late);
    if (through < floor) continue;
    const start = dateAfter(expected, -early);
    return { rule, expected, from: start < earliest ? earliest : start, through };
  }
  throw new Error("Invalid timing range");
}

function observation(event, now) {
  const completed = instant(event.completed);
  const start = instant(event.started ?? event.scheduled ?? event.completed);
  check(start <= completed && completed <= now);
  check(event.category === "general" || (event.category !== "quarterly" && Object.hasOwn(windows, event.category)));
  if (!zone(event.zone)) return null;
  const date = dateInTimeZone(new Date(start), event.zone);
  let leadDays = null;
  if (event.requested != null) {
    const request = instant(event.requested);
    check(request <= start);
    leadDays = (Date.parse(date) - Date.parse(dateInTimeZone(new Date(request), event.zone))) / day;
  }
  return { date, leadDays, category: event.category };
}

function cadence(events, months) {
  // A pair of unrelated events three months apart is weak evidence.
  const required = months === 3 ? 3 : 2;
  if (events.length < required) return false;
  return events.slice(1, required).every((prior, i) =>
    prior.category === events[0].category &&
    Math.abs(Date.parse(advance(prior.date, months)) - Date.parse(events[i].date)) <= 14 * day);
}

function customerTiming(row, now, today) {
  check(Array.isArray(row.events) && row.events.length > 0 && row.events.length <= 3);
  const events = row.events.map(event => observation(event, now));
  const due = instant(row.due);
  check(due === instant(row.events[0].completed) + 90 * day);
  const ready = row.ready == null ? null : instant(row.ready);
  check(ready === null || (ready >= due && ready <= now));
  if (due <= now && ready === null) return { state: "held", reason: "processor" };
  if (events.some(event => !event)) return { state: "insufficient", reason: "timezone" };
  if (events.some((event, i) => i && event.date >= events[i - 1].date)) {
    return { state: "held", reason: "conflict" };
  }
  const { date, category, leadDays } = events[0];
  const quarterly = category === "general" && cadence(events, 3);
  const annual = cadence(events, 12);
  const rule = quarterly ? "quarterly" : annual && category === "general" ? "annual" : category;
  const floor = dateInTimeZone(new Date(ready ?? due), office);
  const planning = rule === "general" ? null : nextWindow(date, rule, today, floor);
  const explanation = quarterly ? "Three verified events follow a quarterly pattern."
    : annual ? "Two verified events occurred about a year apart."
    : planning ? "One verified event has a linked occasion. A repeat is unconfirmed."
    : "A verified completed event supports a 90-day review only.";
  return {
    state: ready === null ? "waiting" : "review", reviewAt: row.ready ?? row.due,
    date, anniversary: advance(date, 12), leadDays, planning, explanation,
    confidence: quarterly || annual ? "high" : "moderate",
  };
}

function lossTiming(row, now, days) {
  const lost = instant(row.lost);
  const due = instant(row.due);
  check(lost <= now && due >= lost + Math.max(90, days) * day);
  return { state: due <= now ? "review" : "waiting", reviewAt: row.due, confidence: "moderate",
    explanation: "A verified closed loss reached or is awaiting its internal review date. Interest is unknown." };
}

const holds = new Set(["contact", "payment", "activity", "concern", "loss", "evidence",
  "processor", "duplicate", "conflict", "deferred", "declined"]);

function snapshot(data) {
  check(data?.version === 1 && Array.isArray(data.rows) && data.total === data.rows.length && data.total <= 500);
  const ids = new Set();
  for (const row of data.rows) {
    check(typeof row.id === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(row.id) && !ids.has(row.id));
    check(row.hold === null || holds.has(row.hold));
    ids.add(row.id);
  }
  return instant(data.asOf);
}

export function retentionTiming(data) {
  const now = snapshot(data);
  const today = dateInTimeZone(new Date(now), office);
  check(Number.isInteger(data.lostDays) && data.lostDays >= 14 && data.lostDays <= 730);
  return data.rows.map(row => {
    const { id, kind } = row;
    check(kind === "customer" || kind === "lost");
    const timing = row.hold ? { state: "held", reason: row.hold }
      : kind === "lost" ? lossTiming(row, now, data.lostDays) : customerTiming(row, now, today);
    return { id, kind, ...timing };
  });
}

function inquiryTiming(row, today) {
  if (row.hold) return { state: "held", reason: row.hold };
  if (!zone(row.zone) || typeof row.date !== "string" || !validBookingDate(row.date) || row.date >= today) {
    return { state: "insufficient", reason: "date_or_zone" };
  }
  return { state: "context", confidence: "low", planning: nextWindow(row.date, "holiday", today),
    explanation: "A previous inquiry mentioned this season. No booking or renewed interest is established." };
}

async function archiveTiming(db) {
  try {
    const records = await loadPreviousInquiries(db);
    check(records);
    const { data, error } = await db.rpc("get_eddy_inquiry_timing", {}, { get: true });
    check(!error);
    const today = dateInTimeZone(new Date(snapshot(data)), office);
    const ids = new Set(records.map(record => record.id));
    check(ids.size === records.length && ids.size === data.total);
    return data.rows.map(row => {
      check(ids.delete(row.id));
      return { id: row.id, ...inquiryTiming(row, today) };
    });
  } catch {
    return null;
  }
}

// For a future Office caller after authentication. No route, queue or writer.
export async function loadRetentionTiming({ user, db }) {
  if (!canSeeRetention(user)) return null;
  try {
    const { data, error } = await db.rpc("get_eddy_retention_timing", {}, { get: true });
    check(!error);
    const rows = retentionTiming(data);
    const archive = hostedOwner(user) ? await archiveTiming(db) : undefined;
    return { ready: true, asOf: data.asOf, rows, archive };
  } catch {
    return { ready: false };
  }
}
