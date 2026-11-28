# Prepared owned-inbox delivery test

Destination: accendollc+eddy-intake-1121@gmail.com (the owner's previously used QA inbox).

The owner approved these exact tests in the chat. Both messages were sent and observed in the owned Gmail inbox on November 22: reply at 22:58:30 UTC and proposal at 23:00:10 UTC. Both also have delivered history. The Website's `proposal_email_enabled` control was briefly enabled for each approved test and restored to false. Every prospecting/nurture/sequence/social/ads switch stayed off. Clearly labeled synthetic records were used; no real customer record, booking or Stripe provider operation was used. The exact approved drafts are retained below.

## Reply email

Subject: [EDDY QA] Website reply delivery check

Internal system test for Michael. This checks reply approval, email delivery and saved history. No booking, payment or customer action is requested. Outbound prospecting remains off.

## Proposal email

Subject: [EDDY QA] Proposal delivery check — no payment requested

Internal system test only. This is not a commercial proposal or invoice. No payment or booking is requested. This checks approval, email delivery and saved proposal history. Outbound prospecting remains off.

The proposal test would use a non-payable `https://example.invalid/no-payment` placeholder and would not create or follow a Stripe checkout link. Final delivery must be evidenced by a signed provider delivery event or an observed matching email; provider acceptance alone is insufficient for inbox confirmation.
