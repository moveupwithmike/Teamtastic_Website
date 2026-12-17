import { createHash } from "node:crypto";
import type { BrandSnapshot, BrandContract, WordingFamily } from "./contracts";

const SIGNATURE = "Michael Glass\nFounder, Teamtastic\nhttps://www.teamtastic.events\n\nPlay. Connect. Celebrate!";
/** Consumes an injected central-library snapshot. No DB/composer/model imports. */
export function brandContract(snapshot: BrandSnapshot, accountId: string, family: WordingFamily, now: Date): BrandContract | null {
  if (Buffer.byteLength(JSON.stringify(snapshot)) > 512 * 1024) return null;
  if (snapshot?.accountId !== accountId || !snapshot.id || !Number.isFinite(Date.parse(snapshot.asOf)) || Date.parse(snapshot.asOf) > now.getTime() || !Array.isArray(snapshot.entries) || snapshot.entries.length > 500) return null;
  const active = snapshot.entries.filter(e => e && e.enabled === true && typeof e.approved_by === "string" && e.approved_by.trim() && typeof e.approved_at === "string" && Number.isFinite(Date.parse(e.approved_at)) && Date.parse(e.approved_at) <= now.getTime());
  if (new Set(active.map(e => e.id)).size !== active.length || active.some(e => !e.id || typeof e.body !== "string" || !Array.isArray(e.tags))) return null;
  const branded = active.filter(e => e.tags.includes("brand:teamtastic"));
  const withTag = (tag: string) => branded.filter(e => e.tags.includes(tag));
  const policies = withTag("role:brand-policy");
  const host = branded.filter(e => e.id === "bae31f98-c6f2-42c1-a718-ad29475662dd"), customization = branded.filter(e => e.id === "548d5dd5-9a25-47f8-9287-a1cc48411ca2");
  const avoid = branded.filter(e => e.kind === "avoid"), evidence = branded.filter(e => e.kind === "needs_evidence");
  if (policies.length !== 1 || host.length !== 1 || customization.length !== 1 || !avoid.length || !evidence.length) return null;
  if (host[0].body !== "Confirm Michael\'s availability before identifying him as the event host. Otherwise, refer to a professional Teamtastic game show host." || customization[0].body !== "Make it your own! Teamtastic experiences can be personalized with company trivia, inside jokes, branded visuals and custom awards. Available customization options will be outlined in your event quote.") return null;
  const prefix = family === "first_contact" ? "first-contact" : family === "follow_up" ? "follow-up" : "reply";
  const guidelines = withTag("role:" + prefix + "-guideline").filter(e => e.tags.includes("channel:email"));
  if (guidelines.length !== 1) return null;
  const guideline = guidelines[0];
  const versionTags = guideline.tags.filter(t => t.startsWith("version:"));
  if (versionTags.length !== 1 || !versionTags[0].slice(8)) return null;
  const version = versionTags[0].slice(8);
  const selected = branded.filter(e => e.tags.includes("channel:email") && e.tags.includes("version:" + version));
  const role = (suffix: string) => selected.filter(e => e.tags.includes("role:" + prefix + "-" + suffix));
  const signatures = role("signature"), subjects = role("subject"), templates = role("template");
  if (signatures.length !== 1 || signatures[0].body !== SIGNATURE || !subjects.length || !templates.length || subjects.some(s => !s.body.trim() || /\r|\n|^\s*(?:re|fwd?)\s*:/i.test(s.body))) return null;
  const tagNumber = (tag: string) => { const found = guideline.tags.filter(t => t.startsWith(tag)); return found.length === 1 ? Number(found[0].slice(tag.length)) : NaN; };
  const count = tagNumber("subject-count:");
  if (!Number.isInteger(count) || count !== subjects.length) return null;
  const min = tagNumber("min-words:"), max = tagNumber("max-words:");
  if (family === "first_contact" && (version !== "first-contact-v2" || min !== 100 || max !== 150 || count !== 4 || !role("cta").length || templates.some(t => !t.body.includes("More than games. An experience.")))) return null;
  const lengthTags = guideline.tags.filter(t => t.startsWith("length-policy:"));
  const questionLed = family === "inbound_response" && version === "reply-concise-v1";
  if (questionLed) {
    // Intentional absence, not a null/sentinel/default masquerading as an approved band.
    if (lengthTags.length !== 1 || lengthTags[0] !== "length-policy:question-led" || guideline.tags.some(t => /^(?:min|max)-words:/.test(t))) return null;
  } else if (lengthTags.length || !Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > 1000) return null;
  return {
    snapshotId: snapshot.id, digest: createHash("sha256").update(JSON.stringify(snapshot)).digest("hex"), wordingFamily: family, version,
    sourceIds: [...new Set([...selected, ...policies, ...host, ...customization, ...avoid, ...evidence].map(e => e.id))].sort(),
    subjects: subjects.map(e => ({ id: e.id, text: e.body })).sort((a,b) => a.id.localeCompare(b.id)),
    approvedTemplates: templates.map(e => ({ id: e.id, text: e.body })).sort((a,b) => a.id.localeCompare(b.id)),
    lengthPolicy: questionLed ? { mode: "question_led_reply", version: "reply-concise-v1" } : { mode: "bounded" },
    minWords: questionLed ? null : min, maxWords: questionLed ? null : max, signature: SIGNATURE, voice: "friendly_playful_professional",
    hostRule: "founder_is_not_confirmed_host", customizationRule: "only_approved_options_with_scope_conditions",
    humanReviewRequired: true, prohibitedPhrases: [...new Set([...avoid, ...role("avoid")].map(e => e.body))].sort(), requiresEvidence: [...new Set(evidence.map(e => e.body))].sort(),
  };
}
