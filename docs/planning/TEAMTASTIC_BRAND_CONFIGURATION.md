# Teamtastic brand configuration

The owner approved the Step 2 wording on November 29, 2026 for draft use, with publishing and outbound kept Off. The authoritative runtime records are in the Website Office Voice library (`/office/voice`), not in hardcoded marketing templates. The exact approved wording, ten rotating hooks, voice, host rule and guardrails are recorded in [the approval snapshot](../tracking/evidence/2026-11-29-approved-brand/approved-configuration.json).

Primary positioning: **More than games. An experience.** Official tagline: **Play. Connect. Celebrate!** Voice: energetic, playful, professional, inclusive, conversational, confident, experiential and benefit-driven. Sell memorable experiences, friendly competition, laughter and meaningful team connections, rather than access to games/software.

## Editing without code changes

1. Open Office → Social → Voice library. Edit the wording, label, examples or matching tags. Rules hold the voice, host, review and channel guidance; Avoid entries hold individual prohibited phrases; Needs evidence holds claims requiring substantiation.
2. Matching tags are comma separated. `audience:remote`, `objective:consideration` and `channel:linkedin` restrict where a hook/fact applies. Multiple values for one dimension mean alternatives. No tag for a dimension means broadly applicable. Matching entries are ranked by specificity; preview variations offer the remaining applicable hooks rather than forcing the primary opener every time.
3. The primary positioning uses `role:positioning`. The marketing guardrail rule uses `role:brand-policy`. LinkedIn guidance uses `role:channel-guideline, channel:linkedin, max-length:3000`. Keep `brand:teamtastic` on this configuration. These tags are configuration, not instructions to enable any automation.
4. Saving defaults to review-only and clears prior approval, including when matching tags change. Select approval explicitly only after reviewing the revision. Approval makes an entry eligible as draft material; it never approves a complete post.
5. Use **Preview brand drafts** to choose channel, audience and objective. This is a read-only GET preview. It saves no post, calls no provider and changes no controls. It uses approved text only, reports its selections and shows the guidance for human review.

The preview composes approved paragraphs and rotates hooks. It checks prohibited phrases and a centrally configured channel length without truncating qualifiers. It does not invent customers, testimonials, numbers, availability, discounts or host assignments. Narrative rules are also shown to the reviewer; this is not a semantic fact-checking engine. Free-form Eddie-generated or manually edited drafts still require human review against all guardrails. Eddie's social context now includes explicitly approved hooks, matching metadata and rules.

The scheduled generator remains Off. Its configured Teamtastic path uses the same composer and corporate audience, with objective rotation and manual-only drafts; unconfigured channels or missing approved policy cannot fall back to generic copy. No live automatic generation cycle or public delivery was tested or enabled. Preview audience selection does not infer real audience or engagement data.

## Destination and operating boundaries

One LinkedIn company-page destination is saved as **disconnected, manual-only, write-disabled**, with no credentials/provider ID and no public URL. The owner will supply the public company-page URL separately. Do not guess it or connect an account.

All complete posts require separate human review and approval. No social publishing, outbound communications, Reddit or advertising writes, real Stripe transactions, gameplay, game-server or Host-dashboard operations are authorized by this setup. Those controls remain Off; payment tests remain simulated.
