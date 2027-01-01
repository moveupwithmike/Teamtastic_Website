# Eddy · Phase 6A receptionist practice

This local tool rehearses text conversations with fictional details. It runs outside the Office app. There is no website route, database, session token, customer lookup, microphone, recording, provider, phone number, scheduler, calendar or email client.

## Try it

Open the generated HTML file locally. Select **Corrected size** and click **Run scenario**. The recap should change from 40 guests to 28. Continue the conversation by typing a date and time, or choose **New call** to practice another path.

For free practice, reply **Yes** as its own turn. Try “A team trivia event for 35”, “June 14, 2027”, “3 PM Eastern”, “Actually, it’s 30” and “Read it back”. Check the owner panel, then type “Forget those details”. The structured recap and example reply should disappear. The screen keeps the latest controlled response and never displays the raw typed transcript.

The simulator requires clear permission before collecting details. It limits practice to 24 turns, ignores duplicate and late inputs, and clears the conversation on end, withdrawal, tab hiding, three minutes of inactivity after opt-in or page exit. A prior-provider relationship never authenticates a caller. The example follow-up stays on screen only. Use invented data even though the browser blocks network connections and the page has no persistent storage.

### Two separate dates

Enter “Yes”, “2027-02-11 at 1 PM Eastern”, “Planning call”, “2027-01-11 at 11 AM Pacific” and “Read it back”. Expect the February event and January call in separate time zones. Name the schedule to change, for example “Move the planning call to 10 AM Pacific”. The rehearsal asks before applying an ambiguous correction. A planning call preference has no booking or outreach capability.

## Reproduce locally

From the repository root with the project dependencies already installed, run these commands. The builder only writes a new file. Choose a fresh output path outside the website when rebuilding.

```sh
node --test --test-concurrency=1 scripts/eddy-receptionist/*.test.mjs scripts/eddy-receptionist/{simulated-audio,owner-review}/*.test.mjs
node_modules/.bin/eslint scripts/eddy-receptionist
node scripts/eddy-receptionist/build.mjs ../Eddy-Practice.html
```

The build packages the public corporate FAQ snapshot, the offline conversation logic and 31 scenarios into one HTML file. The security policy permits only the bundled script by hash. The test suite exercises the same built artifact with jsdom. Browser privacy tools and the input filters do not guarantee redaction of arbitrary personal details.

## Limits

This is a deterministic English-language simulation. It supports explicit ISO or spelled-out dates, AM/PM times and the US Eastern, Central, Mountain and Pacific zones or UTC. It will miss some phrasings. The FAQ mapping follows the current order in the corporate FAQ file. Review any FAQ changes before rebuilding.

Scheduling conflicts, event source errors and unavailable staff are scripted inputs. The runner checks the expected final state, with separate tests for key facts and safety boundaries. It does not test speech, actual callers, provider authentication, open-ended AI responses, live calendars, real transfers or compliance. It cannot grant outreach permission or confirm reservations.

## Additional offline checks

Run `npm run test:receptionist` from the project root. Fictional recognition fixtures may now flag a result as ambiguous, unknown, overlapping or clipped. A refusal can still close the session. A flagged guess cannot set a count or confirm a correction. Practice with “Between 15 and 50 guests”, “I attended the game you hosted for another company” and “Do not use AI”. Expect clarification, an unverified prior relationship and then a cleared session.

The handoff and calendar tests exercise a single fictional 15-minute consultation with five-minute buffers in one process. Permissions, clocks, availability and provider outcomes are test inputs. This checks a proposed safety policy only. The simulator has no actual transfer, calendar or identity verification service. Listening quality, audible response time, real-world speech recognition and recovery across restarts still need separate verification.
