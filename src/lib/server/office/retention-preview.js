import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { dateInTimeZone } from "../booking-time";
import { canSeeRetention } from "./retention";
import { canSeeSalesBrief } from "./sales-brief-access";
import { retentionTiming } from "./retention-timing";

const ttl = 5 * 60_000;
const holds = new Set(["identity", "history", "mailbox", "permission", "competing", "changed"]);

export function canPreview(user) {
  return process.env.EDDY_RETENTION_PREVIEW_ENABLED === "true" &&
    /^[a-f0-9]{64}$/i.test(process.env.EDDY_RETENTION_PREVIEW_KEY || "") &&
    canSeeRetention(user) && canSeeSalesBrief(user);
}

function key() {
  return Buffer.from(process.env.EDDY_RETENTION_PREVIEW_KEY, "hex");
}

function revision(row, { prospect, person, company, interest }) {
  return createHash("sha256").update(JSON.stringify([row, prospect, person, company, interest])).digest("hex");
}

function due(row, asOf) {
  const stamp = Date.parse(asOf), now = Date.now();
  if (!(stamp <= now && now - stamp < 60_000) || row.state !== "review" ||
      !(Date.parse(row.reviewAt) <= stamp)) return false;
  // A recently fetched planning window may already have closed at midnight.
  const day = dateInTimeZone(new Date(now), "America/New_York");
  return !row.planning || (row.planning.from <= day && day <= row.planning.through);
}

// Bind the displayed record to one authenticated owner without putting CRM
// identifiers, names or addresses into the browser's selection parameters.
export function previewHandle(user, row, labels, asOf) {
  if (!canPreview(user) || !due(row, asOf) || !["customer", "lost"].includes(row.kind)) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from("retention-v1/" + user.id));
  const payload = JSON.stringify([row.kind, row.id, revision(row, labels), Date.now() + ttl]);
  return Buffer.concat([iv, cipher.update(payload), cipher.final(), cipher.getAuthTag()]).toString("base64url");
}

function selection(user, token) {
  if (typeof token !== "string" || !/^[\w-]{120,350}$/.test(token)) throw Error();
  const raw = Buffer.from(token, "base64url");
  if (raw.toString("base64url") !== token) throw Error();
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAAD(Buffer.from("retention-v1/" + user.id));
  decipher.setAuthTag(raw.subarray(-16));
  const [kind, id, digest, expires] = JSON.parse(Buffer.concat([
    decipher.update(raw.subarray(12, -16)), decipher.final(),
  ]).toString());
  if (expires <= Date.now() || expires > Date.now() + ttl) throw Error();
  return { kind, id, digest, expires };
}

const topics = {
  holiday: "a holiday gathering", largeHoliday: "a holiday gathering",
  appreciation: "an employee appreciation event", retreat: "a retreat",
  reunion: "a family reunion", annual: "an annual event", quarterly: "a quarterly event",
};
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

// Fixed copy only. No notes, inferred budgets, guessed replies or promises.
function compose(row, labels) {
  const first = labels.person?.split(/\s+/)[0];
  if (!first || !/^[\p{L}][\p{L}\p{M}’'-]{0,39}$/u.test(first)) return { hold: "identity" };
  const paid = row.kind === "customer";
  const topic = topics[row.planning?.rule] || "another event";
  const interest = labels.interest;
  const game = interest && /^[\p{L}\p{N}][\p{L}\p{N} &’'-]{1,55}$/u.test(interest)
    ? interest : null;
  const prior = paid ? date.format(new Date(row.date)) : null;
  const opening = paid
    ? "Thank you for choosing Teamtastic for your event on " + prior + ". Are you planning " + topic + "?"
    : "Is " + (game || "a group event") + " something you’re considering at the moment?";
  const offer = paid && game
    ? "If you’d like a change from " + game + ", I’d be happy to suggest a couple of new games for your group."
    : "If it would help, I can send a couple of ideas that fit your group size and timing.";
  return {
    subject: paid ? "Ideas for your next gathering" : "Still considering a group event?",
    body: ["Hi " + first + ",", opening, offer, "Best,\nMike\nTeamtastic"].join("\n\n"),
    basis: paid ? "Verified Teamtastic event · " + prior : "Closed-lost opportunity · no booking assumed",
    why: row.planning ? "The estimated planning window is open." :
      paid ? "The 90-day wait and event review are complete." : "The review date has passed. Current interest is unknown.",
  };
}

export async function loadRetentionPreview({ user, db }, token) {
  if (!canPreview(user)) return null;
  let target;
  try {
    target = selection(user, token);
  } catch {
    return { hold: "changed" };
  }
  try {
    const { data, error } = await db.rpc("get_eddy_retention_preview", {
      reviewer: user.id, purpose: target.kind, source_key: target.id,
    }, { get: true });
    if (error || !data) throw Error();
    if (holds.has(data.decision)) return { hold: data.decision };
    if (data.decision !== "verified" || data.timing.total !== 1) throw Error();
    const [row] = retentionTiming(data.timing);
    const clean = value => value?.trim() || null;
    const labels = { prospect: data.prospect, person: clean(data.person),
      company: clean(data.company), interest: clean(data.interest) };
    if (row.kind !== target.kind || row.id !== target.id || !due(row, data.timing.asOf) ||
        target.expires <= Date.now() || target.digest !== revision(row, labels)) return { hold: "changed" };
    return compose(row, labels);
  } catch {
    return { hold: "unavailable" };
  }
}
