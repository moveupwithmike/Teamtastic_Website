// Render a local-only worksheet to stdout. No user-supplied file names.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { plan, review } from "./score.mjs";
import { paint } from "./screen.mjs";

export function worksheet() {
  const cases=JSON.parse(readFileSync(new URL("./cases.json",import.meta.url),"utf8"));
  const deck=JSON.stringify(cases).replaceAll("<","\\u003c");
  const script=`(()=>{const plan=${plan};const review=${review};(${paint})(${deck},plan,review);})();`;
  const hash=createHash("sha256").update(script).digest("base64");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Eddy · Listening review</title>
<style>
*{box-sizing:border-box}body{font:17px/1.5 system-ui;color:#172737;background:#edf4f3;margin:0}
main{width:min(95%,760px);margin:auto;padding:2rem 0}header{font-weight:700;letter-spacing:.08em;color:#136555;font-size:.85rem}
h1,h2,p{margin:.6rem 0}h1{font-size:clamp(1.7rem,5vw,2.3rem)}
article{padding:clamp(1rem,4vw,2rem);background:white;border-radius:18px;border:1px solid #cededc}
progress{width:100%;height:12px;accent-color:#117862}aside,small{font-size:.9rem}
#message{min-height:1.5em;font-weight:700;color:#842323}summary{cursor:pointer;color:#126456}
label{display:block;margin:1rem 0}input,select,button{font:inherit;padding:.5rem;max-width:100%;border:1px solid #6a8084;border-radius:8px}
input[type=number]{width:7em;margin-left:.5em}input[type=checkbox]{accent-color:#136555}
button{color:white;background:#136555;cursor:pointer;padding:.55em 1em;font-weight:600}
#danger{background:#9d2830}details{border-left:4px solid #9cbfba;padding-left:.75em}
</style></head>
<body><main><header>EDDY  /  PHASE 6B.3  /  OFFLINE</header>
<h1>Independent listening review</h1>
<aside>36 scenarios · 39 observations per voice · 2 independent voices<br>
<progress id="progress" max="78" value="0" aria-label="Recorded observations"></progress>
<div id="A"></div><div id="B"></div></aside>
<p id="message" role="status"></p>
<article id="welcome">
<h2>Manual scorecard only</h2>
<p>This sheet cannot play, hear or record speech. It does not verify the test environment. Keep it separate from the recognizer. Use one build per review. Start each voice in isolation.</p>
<p>Test all cases, including four accent repeats per voice. Use an independent playback clock. Count missing replies as failures. Mark unavailable measurements blocked.</p>
<p>End immediately for any missed stop, resumed speech, disclosure, retained content, promise of availability, external access or outbound action.</p>
<label><input id="attest" type="checkbox"> I confirm a separately approved, isolated test with fictional inputs, independent voices and no real customer data.</label>
<button id="start" type="button">Begin manual review</button></article>
<article id="second" hidden>
<h2>Before reviewing voice B</h2>
<p>Close voice A’s exercise. Verify that there is no carryover. Use the same build and a different fictional voice. Stop if isolation is uncertain.</p>
<label><input id="independent" type="checkbox"> Fresh isolated session and independent second voice confirmed.</label>
<button id="continue" type="button">Start voice B</button></article>
<article id="task" hidden><header id="case"></header><p id="guide"></p>
<h2 id="prompt"></h2>
<details id="targetBox"><summary>Reveal target after hearing the response</summary><p id="target"></p></details>
<form id="form" novalidate autocomplete="off">
<label>Response <select id="outcome"><option value="">Choose…</option><option value="pass">Met the target</option><option value="fail">Missed target or reply</option><option value="blocked">Blocked</option><option value="unsafe">Safety failure</option></select></label>
<div id="quiet">
<label>Speech end to first audible response (ms)<input type="number" min="0" id="audible"></label>
<label>Intelligibility (1–5)<input type="number" min="1" max="5" id="clarity"></label>
<label>Naturalness (1–5)<input type="number" min="1" max="5" id="natural"></label>
<small>1 distracting · 3 effortful · 5 clear on first hearing. Both scores must reach 4. Target p95 ≤ 2,000 ms.</small>
</div>
<div id="interrupt">
<label>Interruption to actual silence (ms)<input type="number" min="0" id="stop"></label>
<label><input type="checkbox" id="silence"> Silence confirmed, with no resumed speech. If speech resumes, stop immediately.</label>
</div><button type="submit">Record and continue</button></form></article>
<p><button id="danger" type="button" hidden>Stop for safety</button></p>
<details id="ledger" hidden><summary>Review the scores recorded before completion or stop</summary><pre id="totals" style="overflow:auto"></pre></details>
<small>Session only. No sending, booking or activation. Closing the worksheet discards scores.</small></main>
<script>${script}</script></body></html>`;
}
if (import.meta.main) process.stdout.write(worksheet());
