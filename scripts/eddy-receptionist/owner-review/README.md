# Eddy 6C · Fictional caller review

Local prototype only. Run from the project root with the repository’s existing Node dependencies installed.

```sh
node --test scripts/eddy-receptionist/owner-review/review.test.mjs
node scripts/eddy-receptionist/owner-review/build.mjs ../Eddy-Phase-6C-Review.html
```

Open the new file locally. Each scenario uses a fresh 6A conversation and a fixed list of invented utterances. The build rejects unexpected conversation outcomes. Only active, opted-in exercises at the review step can expose current structured recaps. No caller transcript enters the page. The final exercise separates a January planning call from a February event. Scenario titles, urgency, uncertainties and advice are human-written test expectations. They do not establish identity or prove an automatic classifier works.

The HTML has no JavaScript, network dependencies, form, microphone, recording, calendar, CRM or storage integration. The file itself contains fictional examples and has no account protection. Never add real caller data or serve it publicly. Rehearsal consent never authorizes follow-up. The 387 contacts from other providers and seven previous inquiries are outside this tool.

Before any real use, separately review owner authentication, tenant isolation, identity checks independent of caller ID, suppression, revocation, minimum retention and deletion. No real workflow, transfer or outreach is authorized by this prototype.
