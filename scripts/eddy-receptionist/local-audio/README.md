# Eddy 6B.2 · Offline fictional speech rehearsal

The macOS batch test generates both sides of five fictional conversations in memory. No customer data, live speech, device input, speaker playback, speech service, Office login or phone is involved. Nothing here is imported into the site. The silent 6B.1 viewer still works independently.

## Run locally

From the repository root, use Node 24 or later on macOS with Command Line Tools, sandbox-exec and the two installed compact English voices Samantha and Aaron.

```sh
npm run test:receptionist
sh scripts/eddy-receptionist/local-audio/rehearse.sh --fictional-only
```

The first command runs portable tests, including 6A and 6B.1. The second is the separate, explicit opt-in for synthetic speech. Ctrl+C aborts. Only the compiled helper is written to a temporary directory and the launcher removes it on exit. The renderer, recognition logic and child processes run with a clean environment and a macOS policy denying network access, Mach service lookup, microphone use and file writes. Each helper invocation must see the OS deny source write access and a loopback bind before looking up a voice. The probe sends no traffic. A missing voice or failed probe stops the run. Do not weaken the policy or substitute an online engine.

## What is tested

- A native worker sends mono voice samples through an anonymous pipe. The runner converts them to signed 16-bit 16 kHz PCM, with one fixed caller voice and a separate response voice. No audio file, saved transcript, model download or online fallback.
- The recognizer learns acoustic patterns from the fictional vocabulary each run. It compares frame energy and differences at several time scales using dynamic time warping. Each trial is rendered again and perturbed with delay, reduced gain and low noise. It sees samples only. The expected line is checked separately. Ambiguous or distant matches yield no phrase. The score is a similarity heuristic, with no claim of calibrated speech confidence.
- Q01–Q24 cover intake, corrections, FAQ routing, consultations, clock changes and ambiguous counts. Each scene has a new fixture opt-in. Only accepted matches enter the existing decision engine as recognized words. The lab is limited to 24 turns and three minutes per scene. A wrong fact, state or missing response fails the run.
- S01 checks isolation. S02–S15 reuse this run’s matched phrases, inject lifecycle events and test in-memory cancellation, confirmation, privacy, opt-out and recovery. Four tests explicitly verify an interrupted reply buffer was zeroed. Input loss, tab hiding, echo and output timeouts are injected conditions. Unknown phrases, a second overlapping voice and fifteen versus fifty are checked separately.
- The reported p95 starts when the complete input buffer is available and ends when the complete reply buffer is ready. It includes recognition, dialogue processing and response synthesis. It excludes reference generation and simulated clock ticks.

## Limits

Only fixed fictional vocabulary and the installed voices are tested. Never treat this as evidence of open-ended dictation, real caller accuracy, naturalness, audible response latency, physical interruption time or device release. Those remain separate evaluations. No live microphone, real customer data, provider access, calendar, CRM, outreach or production configuration is authorized by this rehearsal.
