// Pure, review-only composition. Every word comes from the approved library;
// this module has no database writes, provider calls or publishing capability.
export function hasVoiceTag(entry, tag) {
  return voiceTags(entry).includes(tag);
}

function voiceTags(entry) {
  return Array.isArray(entry.tags) ? entry.tags.filter(tag => typeof tag === 'string') : [];
}

function applicable(entry, selections) {
  return Object.entries(selections).every(([key, value]) => {
    const values = voiceTags(entry).filter(tag => tag.startsWith(`${key}:`));
    return !values.length || values.includes(`${key}:${value}`);
  });
}

function ranked(entries, selections) {
  return entries.filter(entry => applicable(entry, selections)).map(entry => ({
    entry,
    score: Object.keys(selections).filter(key => voiceTags(entry).some(tag => tag.startsWith(`${key}:`))).length,
  })).sort((a, b) => b.score - a.score);
}

function normalize(value) {
  return String(value || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function buildBrandDraft({ voice, channel, audience, objective, variation = 0 }) {
  const rules = voice.rules || [];
  const policy = rules.find(entry => hasVoiceTag(entry, 'role:brand-policy'));
  const guideline = rules.find(entry => hasVoiceTag(entry, 'role:channel-guideline') && hasVoiceTag(entry, `channel:${channel}`));
  if (!policy || !guideline) return { ok: false, reason: 'approved_brand_guidelines_missing' };
  const selections = { channel, audience, objective };
  const hooks = ranked(voice.openers || [], selections);
  if (!hooks.length) return { ok: false, reason: 'approved_hook_missing' };
  const offset = Number.isFinite(Number(variation)) ? Math.max(0, Math.trunc(Number(variation))) : 0;
  // Start with the most specific match, then offer other applicable hooks.
  // A uniquely specific primary opener must not crowd out every alternative.
  const hook = hooks[offset % hooks.length].entry;
  const fact = ranked(voice.facts || [], selections)[0]?.entry;
  const positioning = (voice.phrases || []).find(entry => hasVoiceTag(entry, 'role:positioning'));
  const signature = (voice.signatures || [])[0];
  const used = [hook, fact, positioning, signature].filter(Boolean)
    .filter((entry, index, entries) => entries.findIndex(other => other.body === entry.body) === index);
  const caption = used.map(entry => entry.body).join('\n\n');
  const normalized = ` ${normalize(caption)} `;
  if ((voice.avoid || []).some(entry => {
    const phrase = normalize(entry.body);
    return phrase && normalized.includes(` ${phrase} `);
  })) return { ok: false, reason: 'prohibited_wording' };
  // A centrally editable channel limit never truncates a claim or its qualifier.
  const limitTag = voiceTags(guideline).find(tag => tag.startsWith('max-length:'));
  const limit = Number(limitTag?.split(':')[1]);
  if (!Number.isInteger(limit) || limit < 1 || caption.length > limit) return { ok: false, reason: 'channel_length_or_config' };
  return {
    ok: true, caption, hook: hook.body, cta: '', audience, channel, objective,
    status: 'draft', approved_at: null, scheduled_for: null,
    requires_manual_post: true, automatic_publishing: false,
    voice_sources: [...used, policy, guideline, ...rules.filter(entry => entry !== policy && entry !== guideline), ...(voice.avoid || []), ...(voice.needs_evidence || [])]
      .map(entry => ({ id: entry.id, label: entry.label })),
    guidance: rules.filter(entry => applicable(entry, {channel})).map(entry => ({label: entry.label, body: entry.body})),
    reason: `Approved hook matched audience ${audience}, objective ${objective} and channel ${channel}; variation ${offset + 1}. Human review required; no live audience or performance data inferred.`,
  };
}
