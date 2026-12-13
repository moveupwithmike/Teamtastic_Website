import { hasVoiceTag } from "./social-brand-drafts";

// Pure composition from approved central entries, with identity-only substitution.
// No model, provider call, persistence or outbound capability.
export function buildFirstContactPreview({ voice, companyName, variation = 0, personalization = false, identityVariant = 0 }) {
  const emailEntry = (entry, role) => hasVoiceTag(entry, "brand:teamtastic")
    && hasVoiceTag(entry, "channel:email") && hasVoiceTag(entry, `role:${role}`);
  const policy = voice.rules.find(entry => hasVoiceTag(entry, "brand:teamtastic") && hasVoiceTag(entry, "role:brand-policy"));
  const guideline = voice.rules.find(entry => emailEntry(entry, "first-contact-guideline"));
  const signature = voice.signatures.find(entry => emailEntry(entry, "first-contact-signature"));
  const templates = voice.phrases.filter(entry => emailEntry(entry, "first-contact-template"));
  if (!policy || !guideline || !signature || !templates.length) return { ok: false };
  const numberTag = prefix => Number(guideline.tags.find(tag => tag.startsWith(prefix))?.slice(prefix.length));
  const min = numberTag("min-words:"), max = numberTag("max-words:");
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 90 || max > 150 || max < min) return { ok: false };
  const offset = Number.isFinite(variation) ? Math.max(0, Math.trunc(variation)) : 0;
  const index = (offset + identityVariant) % templates.length;
  const template = templates[personalization && index === 0 ? 1 % templates.length : index];
  const content = template.body.replaceAll("{{company_name}}", companyName || "your team");
  // Unknown placeholders never leak into an email. Count only body, not signature.
  const words = content.trim().split(/\s+/u).length;
  if (/{{|}}/.test(content + signature.body) || words < min || words > max
    || !/https:\/\/(?:www\.)?teamtastic\.events(?:\/|\s|$)/i.test(signature.body)) return { ok: false };
  const caption = `${content}\n\n${signature.body}`;
  const normalize = value => ` ${value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()} `;
  if (voice.avoid.some(entry => normalize(caption).includes(normalize(entry.body)))) return { ok: false };
  return { ok: true, caption, word_count: words, voice_sources: [template, signature, guideline, ...voice.rules, ...voice.avoid, ...voice.needs_evidence].map(({id,label}) => ({id,label})) };
}
