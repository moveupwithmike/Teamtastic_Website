# Website video and voice evidence — November 22, 2026

Scope: Website and Website Office. Stripe simulated; outbound, social, advertising and organic discovery/scoring/drafting remain off. No customer email was sent. No database schema or worker change was made.

## Video path

A signed-in Chrome request to /office/distribution failed with digest 1969426552. Production logs identify an inline callback being passed across the server-action boundary. Replaced it with the registered runOfficeAutopilot action; the existing action was not invoked. Build/type/lint passed, and the owner page loaded after release.

Created only QA draft cf76170b-6e80-4bb3-8bfe-13dad5b3f57e, then queued render 64316481-d086-4f1d-a41a-ac6f845fbd09. Chrome recorded a branded card video and uploaded a 3,028,412-byte MP4 into private distribution-media storage. The job reached done, media attached to the same draft, and Chrome's file player reached the end (approximately eight seconds). Download returned 200/video-mp4 and a valid MP4 header. A separate avconvert decode/transcode exited 0. The original MP4 and screenshots are adjacent. Both approved_at and published_at remain null. Optional unattended external rendering and social publication were not exercised.

The initial download through the old local backend key failed. Used the narrow signed link issued by the authenticated Website for this synthetic file instead; no key was rotated or new access created. Native codec verification needed normal system access; the successful normal-access run is retained.

## Voice path

Two synthetic typed prompts explicitly requested a fixed QA reply and no actions. Both the real AI endpoint and private ElevenLabs speech endpoint returned 200. Chrome showed Audio playing with the corresponding text response. No microphone permission was changed, no ambient audio was recorded, and no action was approved. The owner subsequently confirmed the two-way microphone/live conversation test: Eddy answered aloud. Evidence is owner-voice-confirmation.json. Scheduled voice briefs remain off.

## Remaining modules and release

95 selected assertions across 11 files passed: video queue/retry/upload/attachment, voice authentication/provider failures, reply/proposal behavior, queues/stop rules, simulated payment reconciliation and organic discovery gates. No new tests were added for the two one-line callback corrections; the live media page and production RSC error are the direct regression evidence. The final organic page callback fix passed build/type/lint and its ten backend guard tests; its final authenticated UI check was deferred when browser focus changed. It was not treated as proof of discovery running.

Final release dpl_2YMXozU6iRgwcKKjswoLttRp479U changes only those two Website page callbacks. No dependency or hosting-configuration change. Production build and TypeScript passed. Scoped lint has no errors and one existing image warning on the media page. All 106 public pages and seven API/access boundaries passed after final promotion.

A read-only audit found RLS on 17 selected Website tables and no anonymous SELECT; 16 deny ordinary browser SELECT, while leads has an admin-role policy. Retention/shared-permission and all-owner-panel review remain open. Gmail polling remains healthy.

## Browser scope incident

An offscreen native format click was intercepted by the shared Host Login link. Returned to Website immediately; no Game/Host code, settings or records changed. A later Chrome focus change was detected before another input and the tool blocked it. Continued in a separate Website window. Subsequent focus changes also blocked input, so the final organic-owner-page check was left unverified rather than sending actions into the user's Game tab.

## Owner voice confirmation

The owner confirmed that Start live voice followed by the test phrase produced an audible Eddy response. Combined with the captured real text-to-audio requests/playback and automated safety checks, M23 moves to Working for Website conversation. No configuration was changed; scheduled voice briefs remain off. Current inventory: 20 Working and 8 Partial.
