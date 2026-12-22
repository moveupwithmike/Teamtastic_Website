Title: Preserve business-day follow-up dates and enforce three cold emails across campaigns

Draft PR body (not posted):

Cold outreach previously planned follow-ups from API acceptance plus elapsed minutes, and the final handoff lacked a recipient-wide three-email cap. This inactive local package plans from confirmed delivery, handles receipt/finalization ordering, preserves stops and completes after three cold emails across campaigns.

This PR would publish devtools SQL/rendering/test source and evidence only. It adds no runtime/worker or migration-runner wiring, config changes, dependencies, deployment or provider activation. The deployment guard and cron definitions remain unchanged. Hosted SQL installation requires separate baseline/permission/record-impact review and approval; the current artifact is not a complete hosted installer.

Validation: 36 saved-date integration, 38 calendar/cap and 33 full-schema/security groups pass locally with fictional records/fake sender; scoped lint, syntax, frozen/offline-import dependency checking and exact owned cleanup pass. Failed runs remain in the evidence. These manual harnesses are not automatically executed by current GitHub CI. Required existing GitHub checks and actual no-deployment verification must be recorded after an approved push.

Sending/enrichment, social, Reddit and ad writes remain off; Stripe simulated. Named contacts/tasks/Gmail and live game/server/host remain unchanged. All five production findings and seven Phase 2 deferrals stay open pending their separate acceptance/application. No deployment, SQL application, hosted fixture mutation, merge or activation is authorized by opening this draft.
