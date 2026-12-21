# Approved G1 production application — PASS

The owner explicitly approved removing only authenticated TRUNCATE on public.leads, rechecking the baseline, verifying the change and updating the status table. PR #79 must remain unmerged; no deployment or activation.

The fresh bounded, catalog-only baseline matched the exact frozen review package. The installed DDL-hook metadata also matched. The unchanged SQL package was applied once through Supabase apply_migration. Its transaction checked the complete baseline before the revoke and required the exact one-permission expected snapshot afterward, with 10-second statement and 1-second lock deadlines.

An independent read-only post-application snapshot equals the exact expected result: authenticated effective TRUNCATE is false. All other checked ACL entries, effective privileges, roles/memberships, columns, policies, triggers, constraints and indexes remain unchanged. The DDL hook remains unchanged. Migration ledger receipt: 20261221224152 / g1_authenticated_leads_truncate, one stored statement. SQL SHA-256: cf2e7a084547d06727b5022cd870b9ee8d948d9badbb09f22fae0a346edf5eb9.

Verification used permission/catalog metadata; no hosted TRUNCATE attempt, lead-row read or lead-row mutation was performed. Existing isolated denied-access and permitted-CRUD tests remain the behavioral evidence; production metadata confirms those permission/policy definitions were preserved. This is not an assertion that all Website security findings are resolved.

PR #79 independently remains OPEN, DRAFT and unmerged. Its required dependency-audit failure is unresolved. Guard SHA-256 remains d0503596a77987f2d5b0f0a2221f42ab2770f6a0126893ee05def78166f2484c. No push, merge, deployment, enrichment, sending, social publishing, Reddit/ad writes, schedule activation or provider action. Stripe simulated. Named records/tasks, Ashley, Gmail, gameplay/server/host untouched. Seven Phase 2 deferrals and all five original production findings stay OPEN; G1 is a separate additional concern.

The frozen pre-application manifest and earlier receipts retain their historical NOT APPLIED/PENDING language. This new receipt supersedes that language for G1 current status without changing the reviewed SQL or rewriting original evidence.
