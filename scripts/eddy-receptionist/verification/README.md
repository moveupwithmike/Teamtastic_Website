# Caller verification and private review rehearsal

This local exercise connects the receptionist conversation to a fictional account check. Run from the website root using Node 24 or newer. The demo displays seven synthetic outcomes to the operator. The tests require no dependencies outside the repository.

```sh
node --permission --allow-fs-read=. scripts/eddy-receptionist/verification/demo.mjs
node --permission --allow-fs-read=. --test --test-isolation=none scripts/eddy-receptionist/verification/lab.test.mjs
```

## Three separate roles

- **Caller** accepts fixed exercise keys only. Permission for AI intake, owner review, verification, handoff and consultation are independent. The caller sees conversation states only. Prior inquiries, caller ID, names, previous host relationships and attendance are insufficient evidence.
- **Verifier** simulates an independently authenticated account. Only the customer fixture can issue a single-use proof bound to this exercise and revision. Copies, replays and other sessions fail. These practice limits allow three attempts, 60 seconds from proof issuance and five minutes for a session. A clock fault closes the session.
- **Owner** can read a frozen projection when the caller permits review. The projection separates caller statements from simulated evidence, records missing details and allows no actions. The caller's other-provider claim and previous inquiry remain separate from customer history. No real records are loaded. No transcript, personal identifiers, provider handles, outreach draft or meeting credentials are returned.

A new utterance invalidates outstanding permission and proof. Refusal, ambiguity, withdrawal, a human request, a private lookup or an urgent support request closes the protected exercise. An anonymous human-help route must remain independent of the account check. Expiry is enforced on use. The driver closes completed sessions. Never persist projections or reuse an old eligibility result.

## Example integration

```js
import {createVerificationLab} from "./lab.mjs";
const {caller, owner, verifier} = createVerificationLab().open("customer");
for (const key of ["optIn","request","event","planning","consultation","review","confirm"]) caller.say(key);
caller.consent("verify");
verifier.accept(verifier.proof());
caller.consent("review");
const recap = owner.review();
caller.consent("consultation");
const matched = owner.consultationMatches({
  date:"2027-01-11", time:"11:00", zone:"America/Los_Angeles"
});
const ticket = owner.connect("consultation");
// Pass ticket and owner to a fictional handoff lab before closing this session.
owner.close();
```

One owner connection can be issued for a consented scope. Each ticket is an opaque identity held in memory. The handoff lab consumes the exact ticket and matching owner once. A customer handoff uses the separate `handoff` scope. Consultation requires an explicitly confirmed recap before verification. Revocation invalidates existing tickets even if the caller later gives fresh permission. A change to the conversation requires a new review and verification.

Recheck the exact preference immediately before a fictional claim. The eligibility predicates never authorize a booking, a transfer, an invitation or a message. Their values cannot replace separate scheduling and human approval checks.

## Release limits

This is a capability simulation in one process. The test driver can create every fixture and holds all three ports. It provides no authentication for live users or proof of real-world identity. Do not expose the driver or verifier to a caller. A production design needs independent account evidence, tenant and owner enforcement, authenticated events, shared retry limits, durable replay prevention, permission withdrawal across concurrent sessions and an approved retention policy. No CRM access, network, microphone, AI provider, phone, scheduling, storage or sending is integrated.
