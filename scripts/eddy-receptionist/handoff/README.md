# 6D consultation and handoff rehearsal

This is a local, fictional exercise. Every method belongs to the trusted test driver. Never expose it to a caller, embed it in the website, or connect it to booking or telephone services. It has no connection to customer data, messages, calendar resources or transfers. All outcomes describe the simulation.

From the repository root with Node 26, run the original contract tests and this suite together.

```sh
node --permission --allow-fs-read=. --test --test-isolation=none scripts/eddy-receptionist/handoff-calendar.test.mjs scripts/eddy-receptionist/handoff/lab.test.mjs
```

## Try the fixtures

Use `createHandoffLab()` from `lab.mjs`. Each instance starts on Friday, January 8, 2027 at 15:00 UTC, with staffing off and calendar availability unknown. Move the fictional clock forward with `advance(milliseconds)`. Each rehearsal session lasts at most five minutes.

- For a consultation, use the [6C exercise](../verification/README.md). Call `lab.open(owner.connect("consultation"),owner)` before closing it. Only a single-use ticket from the exact verified owner can supply the preference. Require a reviewed planning time, current identity evidence, matching consultation and separate consultation consent. An event preference alone cannot qualify.
- Model calendar availability with `lab.calendar([], 'ok')`. Replace the empty array with busy intervals expressed as UTC millisecond pairs. Two synthetic openings on Monday, January 11 start at 19:00 and 20:00 UTC, equivalent to 11 AM and noon Pacific. Each consultation lasts 15 minutes with five minutes of buffer on both sides. All timings and hours are examples.
- `lab.availability(session)` checks the calendar without holding anything. The operator must call `lab.approve(session)` for an opaque, one-minute ticket. `lab.claim(session,ticket)` checks authority, review revision and availability again. Refresh the calendar fixture before 30 seconds have elapsed. At that threshold the feed is stale and claims are blocked. The driver can select `rejected`, `lost_request` or `lost_reply` instead of `ok` before the claim. An ambiguous result locks the slot until `lab.reconcile(ticket)` reads the simulated provider. A definite release allows one separately approved retry per session. No invitations or callbacks exist.
- For anonymous human help, use `lab.open(call)` with a fresh conversation ending at `human_option`. Customer help requires a separate authenticated exercise and `lab.open(owner.connect("handoff"),owner)`. Set fixture staffing through `lab.staffing({desk:true,support:true})`. The driver chooses a controlled reason and supplies separate affirmative transfer consent via `lab.transfer(session,reason,true)`. Refusing automated intake alone never supplies this consent. The anonymous desk accepts person, declined_ai, complaint and uncertain. Urgent goes to support only. Customer requires an independent 6C handoff decision. No destination, identity or recap is passed along.
- `lab.signal(session,ticket,'accepted')` tests a simulated answer. Use `lab.poll(session,ticket)` to detect a silent provider after advancing the clock. A decline, delay of 30 seconds, outage, disconnect, interruption, revoked permission or withdrawn staffing prevents a later answer. Use `lab.stop(session)` immediately on withdrawal or hangup. Fictional staffing hours are weekdays 14:00–22:00 UTC. Fallback is a status for manual review, with no promise of a callback.
- `lab.restart()` replaces the coordinator, disables both routes and clears the availability feed. Reconfigure the fictional calendar to reconcile a retained ticket. The previous session cannot resume intake or issue another hold.

- `lab.crash()` discards sessions, transfer tokens and journal keys. The fixture serializes only the sequence number, time slot, attempt count and simulated status per journal row inside memory. The replacement reads that copy and a separate simulated provider ledger. Call `lab.recover()` for aggregate outcomes. Unknown, expired or non-successful lookups cannot release an uncertain slot. Recovery makes no new claims.

## Remaining limits

The fixture driver still controls simulated account evidence, clock progression, polls, availability, staffing and reasons. The tickets are opaque JavaScript objects. This is a synchronous, single-process simulation with no durable storage. Restart covers coordinator replacement with an intact in-memory provider and journal. The crash exercise models serialization and identity loss in a single process. Real process crashes, cross-process races, authenticated provider events, irreversible delivery, identity proof, operating policies and approved fallback wording remain outside this exercise. A mock hold does not reserve a real consultation, host or event.
