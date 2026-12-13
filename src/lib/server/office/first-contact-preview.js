import { hasVoiceTag } from "./social-brand-drafts";

export const FIRST_CONTACT_VERSION = "first-contact-v2";
const normalize = value => ` ${value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
const emoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u;

// Pure approved-library composition. Assignment metadata is returned, never
// persisted here: a preview is not an outreach draft, send or performance event.
export function buildFirstContactPreview({ voice, companyName, jobTitle = null, prospectId = null, requestedSubject = null, variation = 0, identityVariant = 0 }) {
  const emailEntry = (entry, role) => hasVoiceTag(entry, "brand:teamtastic")
    && hasVoiceTag(entry, "channel:email") && hasVoiceTag(entry, `version:${FIRST_CONTACT_VERSION}`) && hasVoiceTag(entry, `role:${role}`);
  const pick = (entries, role) => entries.filter(entry => emailEntry(entry, role));
  const policy = voice.rules.find(entry => hasVoiceTag(entry, "brand:teamtastic") && hasVoiceTag(entry, "role:brand-policy"));
  const guideline = pick(voice.rules, "first-contact-guideline")[0];
  const signature = pick(voice.signatures, "first-contact-signature")[0];
  const templates = pick(voice.phrases, "first-contact-template");
  const subjects = pick(voice.phrases, "first-contact-subject").sort((a,b) => a.id.localeCompare(b.id));
  const ctas = pick(voice.phrases, "first-contact-cta");
  const prohibited = [...voice.avoid, ...pick(voice.rules, "first-contact-avoid")];
  if (!policy || !guideline || !signature || !templates.length || !subjects.length || !ctas.length) return { ok: false };
  const numberTag = prefix => Number(guideline.tags.find(tag => tag.startsWith(prefix))?.slice(prefix.length));
  const min = numberTag("min-words:"), max = numberTag("max-words:"), subjectCount = numberTag("subject-count:");
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 100 || max > 150 || max < min || !Number.isInteger(subjectCount) || subjectCount !== subjects.length) return { ok: false };
  const offset = Number.isFinite(variation) ? Math.max(0, Math.trunc(variation)) : 0;
  const identity = Number.isFinite(identityVariant) ? Math.max(0, Math.trunc(identityVariant)) : 0;
  const template = templates[(offset + identity) % templates.length];
  const cta = ctas[(offset * 2 + identity) % ctas.length];
  const render = text => text.replaceAll("{{company_name}}", companyName || "your team")
    .replaceAll("{{role_connection}}", jobTitle ? `Your role as ${jobTitle} made me think this might be an idea worth sharing.` : "")
    .replace(/\n{3,}/g, "\n\n");
  // Body alternatives retain the assigned subject unless an approved subject
  // is explicitly requested. No model-created subject can enter the library.
  const subjectEntry = requestedSubject ? subjects.find(entry => render(entry.body) === requestedSubject) : subjects[identity % subjects.length];
  if (!subjectEntry) return { ok: false };
  const subject = render(subjectEntry.body);
  const content = `${render(template.body)}\n\n${cta.body}`;
  // The caller adds a two-word greeting (Hi + saved first name).
  const words = content.trim().split(/\s+/u).length + 2;
  const caption = `${content}\n\n${signature.body}`;
  const allCopy = `${subject}\n${caption}`;
  if (/{{|}}/.test(allCopy) || words < min || words > max || emoji.test(allCopy)
    || /\n/.test(subject) || subject.length > 180
    || /^\s*(?:[-*•]|\d+[.)])\s+/m.test(content) || /\*\*|^\s*#/m.test(content)
    || (content.match(/!/g) || []).length > 1
    || /\b(?:quote|pricing|contract|package)\b|\$\d/i.test(content)
    || !signature.body.startsWith("Michael Glass\nFounder, Teamtastic\nhttps://www.teamtastic.events\n\n")
    || !signature.body.endsWith("Play. Connect. Celebrate!")
    || (caption.match(/Play\. Connect\. Celebrate!/g) || []).length !== 1
    || !content.includes("More than games. An experience.")
    || prohibited.some(entry => normalize(allCopy).includes(normalize(entry.body)))) return { ok: false };
  return { ok: true, subject, caption, word_count: words,
    subject_assignment: { prospect_id: prospectId, subject_entry_id: subjectEntry.id, subject, wording_version: FIRST_CONTACT_VERSION,
      assignment_key: prospectId ? `${FIRST_CONTACT_VERSION}:${prospectId}:${subjectEntry.id}` : null,
      selection: requestedSubject ? "requested_approved_subject" : "stable_prospect_assignment",
      persisted: false, status: "preview_only", delivery_count: 0, response_rate: null },
    voice_sources: [template, cta, subjectEntry, signature, guideline, policy, ...prohibited, ...voice.needs_evidence].map(({id,label}) => ({id,label})) };
}
