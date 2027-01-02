import "server-only";
import { createHash } from "node:crypto";

const channels = ["linkedin","newsletter","partner","instagram","facebook","x","reddit","community"];
const statuses = ["draft","approved","scheduled","published","rejected","archived","proposed","publish_failed","paused"];
const counters = ["visits","engaged","attempts","captures","verified","scored","appointments","paidDeals","deposits","cents"];
const day = 86400000;

export function canSeeMarketing(user) {
  const owner = process.env.EDDY_MARKETING_OWNER_ID;
  return process.env.EDDY_MARKETING_ENABLED === "true" && Boolean(owner?.trim()) &&
    user?.id === owner && user.is_anonymous !== true;
}

function check(condition) {
  if (!condition) throw Error("Unverified marketing report");
}

function count(n) {
  check(Number.isSafeInteger(n) && n >= 0);
  return n;
}

function time(value) {
  check(typeof value === "string" && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
    Number.isFinite(Date.parse(value)));
  return Date.parse(value);
}

// Never serialize provider fields, contact addresses, payment links or tracking parameters.
function display(text, max) {
  check(typeof text === "string" && text.length <= max);
  return text.replace(/https?:\/\/\S+|www\.\S+/gi, "[link]")
    .replace(/\S+@\S+/g, "[email]").replace(/\s+/g, " ").trim();
}

function read(data) {
  const now = time(data.asOf);
  const until = time(data.until);
  const age = Date.now() - now;
  check(data.version === 1 && age >= 0 && age < 60000 &&
    until === Math.floor(now/day)*day && until-time(data.since) === 28*day);
  check(Array.isArray(data.items) && data.items.length === count(data.expected) && data.expected <= 250);
  const ids = new Set();
  const groups = new Map();
  const totals = Object.fromEntries(counters.map(key => [key, 0]));
  let drafts = 0, measured = 0, missing = 0, collisions = 0, snapshots = 0;
  for (const item of data.items) {
    check(typeof item.id === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(item.id) && !ids.has(item.id));
    ids.add(item.id);
    check(channels.includes(item.channel) && statuses.includes(item.status) &&
      [item.valid,item.collision,item.linked].every(v => typeof v === "boolean"));
    const created = time(item.created);
    check(created <= now && !(item.valid && item.collision));
    const copy = display(item.copy, 10000);
    const title = display(item.title, 300);
    const target = typeof item.target === "string" && /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(item.target) ? item.target : null;
    check(!item.valid || (target && target.length <= 500));
    const campaign = typeof item.campaign === "string" && /^[a-z0-9_-]{1,180}$/i.test(item.campaign) ? item.campaign : null;
    check(!item.valid || campaign);
    const version = count(item.revision);
    // Opaque preview only. Do not rewrite historical links or credit a proposed key.
    const key = createHash("sha256").update(JSON.stringify([item.id,version,item.channel,
      item.target,item.campaign,item.copy])).digest("hex").slice(0,24);
    const groupKey = JSON.stringify([item.channel,item.target,item.copy.trim().replace(/\s+/g," ").toLowerCase()]);
    if (!groups.has(groupKey)) groups.set(groupKey, { channel: item.channel, target, copy, title, variants: [] });
    const group = groups.get(groupKey);
    const status = item.status;
    if (status === "draft") drafts++;
    if (!item.linked || !item.valid) missing++;
    if (item.collision) collisions++;
    const seasonal = /\b(holiday|christmas|december|year.end)\b/i.test(title+" "+copy) || /^holiday_/i.test(campaign || "");
    const month = new Date(now).getUTCMonth();
    const stale = seasonal && (month < 8 || new Date(created).getUTCFullYear() !== new Date(now).getUTCFullYear());
    const published = item.published === null ? null : time(item.published);
    const eligible = status === "published" && published !== null && published >= created &&
      published < until && item.linked && item.valid;
    check(eligible ? Boolean(item.metrics) : item.metrics === null);
    let metrics = null;
    if (eligible) {
      const days = count(item.metrics.days);
      check(days <= 28 && item.metrics.scored <= item.metrics.verified);
      metrics = { days };
      for (const field of counters) {
        metrics[field] = count(item.metrics[field]);
        totals[field] = count(totals[field] + metrics[field]);
      }
      // One inquiry can have multiple bookings and deals. Neither can exist
      // for a campaign without any verified inquiry in this reporting window.
      const { verified, appointments, paidDeals, deposits, cents } = item.metrics;
      check(verified > 0 || (appointments === 0 && paidDeals === 0));
      check(paidDeals > 0 || (deposits === 0 && cents === 0));
      measured++;
      if (days) snapshots++;
    }
    group.variants.push({ title, campaign, created: item.created, status, version,
      valid: item.valid, linked: item.linked, collision: item.collision, stale, metrics,
      previewKey: status === "draft" && target ? "eddy_" + key : null });
  }
  check(totals.verified + count(data.unattributed) === count(data.verified));
  const rows = [...groups.values()].sort((a,b) => b.variants.length - a.variants.length || a.title.localeCompare(b.title));
  return { ready: true, since: data.since, until: data.until, rows, inventory: ids.size,
    drafts, missing, collisions, measured, snapshots, totals, verified: data.verified, unattributed: data.unattributed };
}

export async function loadMarketing({ db, user }) {
  if (!canSeeMarketing(user)) return null;
  try {
    const { data, error } = await db.rpc("get_eddy_connected_marketing", {}, { get: true });
    check(!error);
    return read(data);
  } catch {
    return { ready: false };
  }
}
