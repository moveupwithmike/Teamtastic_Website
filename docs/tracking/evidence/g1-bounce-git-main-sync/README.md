# G1 fresh preflight and scoped source publication

The owner requested publication of the reviewed local source to Git main, and a fresh G1 pre-application check. These are separate from permission to apply G1 or deploy the Website.

## Fresh production read-only result

PASS: four bounded metadata operations, 22.638 seconds, 358 logical rows. Both complete snapshots match each other and the frozen reviewed baseline. The installed DDL hook metadata also matches. No application records were read or changed. The signed-in role still has effective TRUNCATE permission on public.leads. The issue is therefore NOT remediated in production.

The frozen SQL SHA-256 remains `cf2e7a084547d06727b5022cd870b9ee8d948d9badbb09f22fae0a346edf5eb9`. Explicit approval to apply this exact change is outstanding. A drift-checked transaction must revalidate the baseline at application time; this receipt is not a substitute for that check. The SQL remains outside automatic migration discovery.

## Selected Git scope

One Website runtime file: `src/app/api/resend/webhook/route.js`; two associated test files. The route preserves receipt evidence, retries failed suppression/bookkeeping safely, rejects conflicting duplicates and prevents delayed delivery events from clearing terminal complaint/bounce status. No composer, sending or scheduling is enabled.

Also included: frozen G1 review package, local fictional verification tools, historical G1/bounce/beta-planning evidence and reconciled module status. Local I1/I2 conversation interfaces and schemas are excluded. Historical references to those worktrees describe their original evidence, not additional published source or activation.

The four verification drivers now import self-contained local QA support. Its underlying isolated-Postgres helper is copied byte-identically from the accepted Git snapshot, with provenance and a mandatory SHA-256 check. The wrapper retains ownership checks, socket pinning, bounded operations, redaction and cleanup. No runtime imports these tools. This packaging avoids dependencies on unpublished experimental code or Git history unavailable on main.

## Fresh focused verification

- Signed webhook unit tests: 13 PASS.
- Actual route / Supabase SDK / PostgREST / private PostgreSQL integration: 12 groups PASS, cleanup verified.
- G1 production-package fictional checks: 20 groups PASS, cleanup verified.
- Captured-hook and representative bounce SQL: 8 groups PASS, cleanup verified.
- Changed QA driver lint passed before the first unit runner attempted startup. Git diff whitespace check passed.

The first unit runner and first G1 package attempt were blocked by filesystem/Docker socket sandbox permissions before application assertions. Original failed receipts are retained. Authorized cache/socket-access reruns passed; no checks were weakened. The integration took 91 seconds including startup and cleanup. Historical full-regression/build evidence remains historical; GitHub's required checks will verify this assembled source.

## Restrictions and remaining gaps

No hosted database change, deployment, live sending, provider activity or activation. Vercel Git deployment guard and cron definitions are byte-identical to main. Enrichment, outbound, social publishing, Reddit and ad writes remain off; Stripe simulated. Named contacts/tasks and Gmail unchanged; gameplay/server/host excluded. All five production findings and seven Phase 2 deferrals remain OPEN. Fifty prospects is an approved batch plan only, not credit/contact/message authorization.

The bounce fix relies on provider retry and does not claim to resolve exhausted retries, all cancellation races or all five production findings. Git publication must not be represented as live remediation. GitHub required-check and Vercel deployment observations will be recorded in the PR before merge.
