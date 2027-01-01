import "server-only";
import { cache } from "react";
import { hostedOwner } from "./hosted-review";
import { loadPreviousInquiries } from "./previous-inquiries";

// Share the validated archive index only within this server render.
export const loadRetentionArchive = cache(loadPreviousInquiries);

// The caller must first pass Office authentication. Keep the archive's separate
// owner restriction even if the two pilots have different designated owners.
export function canSeeRetention(user) {
  const owner = process.env.EDDY_RETENTION_OWNER_ID;
  return process.env.EDDY_RETENTION_ENABLED === "true" && Boolean(owner?.trim()) &&
    user?.id === owner && user.is_anonymous !== true;
}

const reasons = new Set(["contact", "payment", "activity", "concern", "loss", "evidence", "duplicate", "legacy", "processor", "waiting", "review"]);
const kinds = new Set(["customer", "lost"]);

function checked(value) {
  if (!value) throw new Error("Incomplete retention evidence");
}

function timestamp(value) {
  checked(typeof value === "string" && Number.isFinite(Date.parse(value)));
  return Date.parse(value);
}

function label(value) {
  checked(value == null || typeof value === "string");
  return value?.trim().slice(0, 100) || null;
}

function readSnapshot(data) {
  checked(data?.version === 1 && Array.isArray(data.sections) && Array.isArray(data.cards));
  const now = timestamp(data.asOf);
  checked(Number.isInteger(data.lostDays) && data.lostDays >= 14 && data.lostDays <= 730);
  const seen = new Set();
  const totals = { customer: 0, lost: 0, waiting: 0, held: 0 };
  const holds = [];
  for (const { kind, decision, total } of data.sections) {
    const key = kind + "/" + decision;
    checked(kinds.has(kind) && reasons.has(decision) && !seen.has(key) && Number.isSafeInteger(total) && total > 0);
    seen.add(key);
    if (decision === "review") totals[kind] = total;
    else if (decision === "waiting") totals.waiting += total;
    else {
      totals.held += total;
      holds.push({ kind, decision, total });
    }
  }

  checked(data.cards.length === Math.min(50, totals.customer + totals.lost));
  const remaining = { ...totals };
  const cards = data.cards.map(({ kind, due, happened, company, person, package: interest }) => {
    checked(kinds.has(kind) && --remaining[kind] >= 0);
    checked(timestamp(happened) < timestamp(due) && timestamp(due) <= now);
    return { kind, due, happened, company: label(company), person: label(person), interest: label(interest) };
  });
  return { asOf: data.asOf, lostDays: data.lostDays, totals, holds, cards };
}

export async function loadRetention({ user, db }) {
  if (!canSeeRetention(user)) return null;
  try {
    const { data, error } = await db.rpc("get_eddy_retention_review", {}, { get: true });
    checked(!error);
    const snapshot = readSnapshot(data);
    let archive;
    if (hostedOwner(user)) {
      const records = await loadRetentionArchive(db);
      archive = records ? records.length : null;
    }
    return /** @type {const} */ ({ ready: true, ...snapshot, archive });
  } catch {
    // Neither an exception nor a truncated response is evidence of zero reviews.
    return /** @type {const} */ ({ ready: false });
  }
}
