# Eddy Phase 6B.1 · Simulated voice events

Open the generated HTML file locally. The rehearsal is silent. No device, speech engine, recording, telephone, CRM, provider, analytics, website route or network request is required.

Choose **V04 · Correction during playback**, then **Run**. Use **Pause**, **Next event**, the slider or **See result** to inspect the sequence. The first guest count stays visible until the correction is verified. **Stop & clear** discards the replay and timer. Hiding the page or leaving it also clears the display.

## Reproduce

From the repository root with the existing dependencies installed, choose a new output filename outside the site.

```sh
npm run test:receptionist
node_modules/.bin/eslint scripts/eddy-receptionist
node scripts/eddy-receptionist/simulated-audio/build.mjs ../Eddy-Voice-Rehearsal.html
```

The receptionist test command runs both the original text tests and the simulated audio tests. It also runs as part of the existing GitHub check.

## How it works

- A01–A31 replay the existing conversation scenarios through simulated recognition. A baseline yes at the start maps to a scripted tester opt-in. Recognition alone cannot opt in. The tests compare the resulting facts, permission and outcome to the original dialogue.
- V01–V16 model interruptions, confidence, incomplete dates, time zone ambiguity, stale inputs, lost devices, unavailable speech output and privacy stops. Inputs are fixed fictional phrases. The page offers no real capture or arbitrary text entry.
- The lab assigns each new session its own generation. Events carry a session, increasing event ID and, for recognition, an utterance ID. Partial text, repeated finals, earlier sessions and obsolete playback completions cannot supply facts. A stop invalidates pending work. Unknown action types fail closed.
- The acknowledgement threshold of 0.90, 150 ms playback delay, estimated speaking time, 24-turn ceiling and three-minute simulated duration are rehearsal parameters. They do not measure audio quality, recognition accuracy or real latency. Only clock ticks advance virtual time. The viewer advances one frame every 700 ms for readability.
- The viewer replays precomputed frames of fictional cases. Seeking earlier frames is for inspection. The lab itself discards intake on termination. The browser does not persist the replay. The inline script is pinned by its content hash and the policy blocks media and network access.
- Normalization is a bounded English grammar for the test phrases. It handles common English numbers, ordinal dates, years, AM/PM and the zones in the 6A reference. It cannot validate arbitrary speech or guarantee privacy filtering on real input.

## Limits

A simulated pass validates how this code handles injected events. It cannot demonstrate real-world microphone release, noise handling, provider reliability, recording policies, speech timing or transfer behavior. Quiet and noisy audio rounds remain untested. The project website and pilots have no dependency on this harness.
