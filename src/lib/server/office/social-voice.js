import "server-only";

import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export const VOICE_KINDS = [
  "signature", "opener", "phrase", "rule", "avoid", "fact", "needs_evidence",
];

// Loads the enabled, approved voice library grouped by kind. Entries carry
// { id, label, body, examples, source } so both the Office voice page and the
// generators can cite what they used. Fail-open to empty groups: voice is an
// enhancement, never a blocker for the office.
export async function buildVoiceContext(db = getSupabaseAdmin(), { strict = false } = {}) {
  const { data, error } = await db.from("social_voice_entries")
    .select("id,kind,label,body,examples,source,tags,sort_order")
    .eq("enabled", true)
    .not("approved_at", "is", null)
    .not("approved_by", "is", null)
    .order("sort_order", { ascending: true });
  if (error && strict) throw new Error("voice_context_unavailable");
  const entries = error ? [] : (data || []);
  return groupVoiceEntries(entries);
}

export function groupVoiceEntries(entries) {
  const pick = (kind) => entries
    .filter((entry) => entry.kind === kind)
    .map(({ id, label, body, examples, source, tags }) => ({ id, label, body, examples, source, tags: Array.isArray(tags) ? tags.filter(tag => typeof tag === 'string') : [] }));
  return {
    signatures: pick("signature"),
    openers: pick("opener"),
    phrases: pick("phrase"),
    avoid: pick("avoid"),
    rules: pick("rule"),
    facts: pick("fact"),
    needs_evidence: pick("needs_evidence"),
  };
}
