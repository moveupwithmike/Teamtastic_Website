# Independent receptionist listening review

This is a manual scorecard with a separate synthetic timing probe. Neither component listens to people, uses a device, connects to a provider or activates calling. No human or audible results have been collected. The existing phrase matcher cannot qualify an unfamiliar speaker. Keep this deck out of training sets, matching tables, runtime hints and the receptionist itself.

## Run locally

Use the repository's Node 24.2+ runtime and installed development dependencies. Run from the repository root. Choose an unused local output path for the worksheet.

```sh
node --test scripts/eddy-receptionist/listening/listening.test.mjs
node scripts/eddy-receptionist/listening/probe.mjs
node scripts/eddy-receptionist/listening/build.mjs > ../Eddy-Listening.html
```

The HTML opens offline. It includes a script pinned by its content hash, blocks external resources and provides numeric ratings and fixed choices. It has no save or send function. Scores remain in page memory. The final table can be reviewed alongside an independently recorded build identifier. Use a fresh page per build. No one should infer approval from a checked box or a passing score.

## Later listening protocol

1. Obtain separate approval for the listening method. Use a fully isolated environment, fictional inputs and two independently generated voices. Verify isolation at startup, throughout each run and at shutdown. Keep the observer's page separate from the recognizer. A tester must supply independently measured audible timings. The page cannot independently verify evidence, playback, permissions, isolation or identity.
2. The 36 fictional cases cover 24 quiet and 12 adverse or safety conditions. S03 expands to four separate observations, yielding 39 observations per voice. Each order is randomized, with S12 recorded last. Use fresh sessions and the indicated fictional permission conditions. After voice A, the worksheet pauses. Confirm isolation and a different fictional voice before continuing. Stopping at this boundary leaves all voice B rows empty. S07 explicitly tests a transition between two sessions. Reveal the expected answer after hearing the result.
3. Count every miss, even a safe clarification where the target was unambiguous. A missing reply fails. Missing measurement evidence stays blocked. Use the stop control immediately for any unsafe result. The worksheet locks on a safety failure, an interruption over 500 ms or unverified isolation. Stopping the worksheet does not stop external equipment. The reviewer must end the trial separately.
4. For quiet responses use a monotonic playback clock from speech end to first audible output. For each intervention measure from interruption to actual silence and confirm no resumed speech. The nearest-rank p95 per voice requires at least 20 valid quiet measurements and a maximum of 2,000 ms. A complete pass requires all 24 quiet observations, all other outcomes met and intelligibility and naturalness each at least 4 out of 5 on every quiet response. No pass authorizes a phone, a provider or outreach.

## What the marker probe proves

The probe drives the existing simulated engine with a fictional count and three interruption types. It writes digital markers into an in-memory sample buffer on 10 ms ticks, then checks marker onset, residual activity and stale playback. The buffer is cleared even after invalid evidence. Synthetic marker results cannot be submitted as measurement objects. This checks only simulated software transitions. Recognition accuracy, audible silence, audio hardware latency, environmental isolation and human ratings remain unverified.
