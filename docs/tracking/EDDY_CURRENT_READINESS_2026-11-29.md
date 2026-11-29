# Eddy current readiness — November 29, 2026

**Protected intake is published and the public write bypass is closed.** Website PR19 and app PR37 are live; corrected app CI passed13,732 tests/1,046 files. Migration20261129232149 is installed,17 direct anonymous/client/guest writes are denied, and server/staff grants remain. The original approved enquiry saved once; both notices were test-suppressed with zero attempts. Its new records are removed and prior QA details restored. **M04 remains Partial only for an additional post-restriction native-date persistence check awaiting separate approval.** The original direct date-fill tool did not update form state; a non-submitting keyboard check retained the intended date. [Current publication evidence](evidence/2026-11-29-legacy-protected-intake/publication.json).

Step5 evidence consolidation and targeted security review are complete. Security remediation and launch approval remain open. This is the current entry point; older assessment sections are dated history.

## What works and what remains

| Scope | Current evidence | Remaining limit |
|---|---|---|
| Reporting and daily operations (Step1) | Published UI/reporting fixes; owner confirmed daily report arrival. | Future delivery and broader owner workflow are not guaranteed. |
| Brand/manual drafts (Step2) | Owner-approved configuration and draft preview verified; disconnected manual LinkedIn destination. | Public page URL/provider path pending; no publishing cycle. |
| Advertising review (Step3) | Published safety/reporting fixes; configured accounts readable. | Empty inventories; no selected actual budget, positive spend/attribution or live stop/recovery. |
| Website-to-client (Step4) | 79 Website and79 client tests; real rollback handoff/planning/repeat; live ordinary-client attendee/recap/feedback/pending repeat request. | Real payments, external delivery, gameplay and fresh live duplicate-save unverified. Approval/branding retain earlier dated proof. |
| Security and evidence (Step5) | All50 modules indexed;22 Office auth tests; real guest read-denial checks; zero npm vulnerabilities; health clear. | Public write boundary repaired; additional native-date persistence, remaining shared function/policy review and owner sign-off open. |

Current readiness is **35 working in tested scope,7 tested/live-cycle-unverified,2 setup missing,5 partial,1 pending sign-off**. M04 remains Partial for the explicitly unverified post-restriction/native-date live check; its prior public write-boundary defect is fixed. Full module descriptions and per-module next actions are in [the current status table](EDDY_MODULE_ASSESSMENT.md); [the50-module evidence index](evidence/2026-11-29-evidence-security-review/module-evidence-index.json) records file hashes and dates without claiming every path was freshly retested.

## Security findings in priority order

1. **Finish the prepared native-date QA check after separate approval.** The public INSERT permission and permissive policy are removed after endpoints/forms were published and actual capture verified. Normal keyboard date entry survives rerender; a second actual persistence test has not been sent. Preserve QA suppression and do not broaden database access to improve testing.
2. **Finish targeted function/policy review.** The shared project has39 anonymous-callable and452 authenticated-callable privileged function findings. All14 selected client/booking functions deny anonymous EXECUTE, have an empty search_path and retain direct/delegated ownership/admin checks. Four-table guest reads, recap/admin denial, user-role column restrictions and two profile guards passed review. This is not clearance of all shared functions. See [Supabase's privileged-function guidance](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable).
3. **Keep infrastructure/game findings separately scoped.** pg_net is installed in public; two private game registries use unsupported regproc columns. Do not move the extension or alter registries without dependency analysis. No gameplay, game-server or Host modification is included.
4. **Interpret informational warnings correctly.**174 RLS-on/no-policy tables are closed to ordinary row access absent a bypass, not automatically exposed.122 guest-auth policy entries require reviewing actual role/ownership predicates. Supabase anonymous sign-ins use the authenticated role; guest identity must not be treated as staff. See [anonymous sign-in guidance](https://supabase.com/docs/guides/auth/auth-anonymous). Do not add broad policies or disable guest sign-in merely to silence warnings.

The advisor response has127 grouped entries and790 object findings. Earlier127-entry summaries did not preserve object totals, so this is not evidence of790 new defects. Fresh dependency audit includes production and development packages and reports zero vulnerabilities. Health advisors are clear. A narrow last24h level/severity log filter returned no matches; that is not a comprehensive breach/error investigation.

## What owner sign-off would cover

The recorded Website/client servicing and manual review paths, with the exact dated simulation/live limits above. It would not approve autonomous prospecting, publishing, Reddit, ad spend, real payment/refund, gameplay or Host delivery. The stored readiness record remains unsigned; this review did not invoke sign-off or certification actions. Resolve or explicitly scope open security findings before requesting launch approval.

The approved intake runtime and lead access restriction are now published/applied. Operating-controls hash stayed4617c509402c783d6e8874929f128cfb. Stripe remained simulated; publishing, outbound, Reddit and ad writes/monitor remained Off. Existing unrelated local edits were preserved. No messages or payments were sent.

[Detailed verification](evidence/2026-11-29-evidence-security-review/verification.json) · [Step4 proof](evidence/2026-11-29-website-client-acceptance/verification.json)
