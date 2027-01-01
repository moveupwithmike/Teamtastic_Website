import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import { reviews } from "./review.mjs";
import { build } from "./build.mjs";

test("Fixed exercises disclose no identity or account and expose no action", () => {
  const rows = reviews();
  assert.equal(rows.length, 11);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), [
      "evidence", "gap", "guidance", "missing", "permission", "priority", "recap", "state", "title"
    ]);
    assert.doesNotMatch(JSON.stringify(row), /@|\d{3}[-. ]?\d{3}[-. ]?\d{4}|https?:/i);
  }
  assert.equal(rows[0].state, "unverified");
  assert.match(rows[0].guidance, /other provider/);
  assert.equal(rows[1].priority, "Urgent");
  assert.equal(rows[1].state, "human_option");
  for (const i of [2, 3]) assert.equal(rows[i].state, "private");
  assert.equal(rows[4].state, "no_send");
  assert.match(rows[4].guidance, /separate from active deals/);
});

test("No details leak from blocked, stopped or ambiguous consent sessions", () => {
  const rows = reviews();
  for (const i of [1, 2, 3, 7, 8, 9]) {
    assert.ok(!("statements" in rows[i]));
    assert.equal(rows[i].recap, "");
    assert.deepEqual(rows[i].missing, []);
  }
  assert.equal(rows[9].permission, "Withdrawn");
  assert.doesNotMatch(new JSDOM(build()).window.document.body.textContent,
    /93|64|look up their event|cannot get in|my consent|which company is booked/i);
});

test("Fresh sessions, corrected recap and ambiguous time", () => {
  const rows = reviews();
  assert.equal(rows[5].recap, "Team game · 28 guests");
  assert.deepEqual(rows[5].missing, ["date", "local time", "time zone"]);
  assert.equal(rows[6].state, "clarify");
  assert.equal(rows[6].recap, "");
  assert.doesNotMatch(JSON.stringify(rows[6]), /28 guests/);
  rows[5].missing.push("untrusted");
  assert.doesNotMatch(JSON.stringify(reviews()), /untrusted/);
});

test("Deterministic, script-free document with no inputs, connections or storage", () => {
  const html = build();
  assert.equal(html, build());
  const { document } = new JSDOM(html).window;
  assert.equal(document.querySelector("script,link,a,iframe,object,audio,video,form,input,button,textarea,[contenteditable],[src],[href]"), null);
  const style = document.querySelector("style").textContent;
  const hash = createHash("sha256").update(style).digest("base64");
  assert.equal(document.querySelector("[http-equiv]").content,
    `default-src 'none'; style-src 'sha256-${hash}'; form-action 'none'; base-uri 'none'`);
  assert.doesNotMatch(style, /@import|url\(/i);
  const panels = document.querySelectorAll("details");
  assert.equal(panels.length, 11);
  assert.equal(document.querySelectorAll("details[open]").length, 1);
  for (const panel of panels) {
    assert.match(panel.textContent, /No identity, booking or account verified/);
    assert.match(panel.textContent, /Outreach disabled/);
    assert.ok(panel.querySelector("summary"));
  }
});

test("Owner exercises render only the latest allowed structured recap", () => {
  const rows = reviews();
  assert.equal(rows[10].recap, "Event · 2027-02-11 · 13:00 · America/New_York. Planning call · 2027-01-11 · 11:00 · America/Los_Angeles");
  assert.ok(rows.filter(r=>r.state!=="review").every(r=>!r.recap && !r.missing.length));
  const text = new JSDOM(build()).window.document.body.textContent;
  assert.doesNotMatch(text, /you hosted us|we want a team game|it will be 28|46 guests|first name|attended the game/i);
});
