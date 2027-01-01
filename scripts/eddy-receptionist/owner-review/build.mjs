import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { reviews } from "./review.mjs";

const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function exercise(row, index) {
  const { priority, title, recap, missing, permission, gap, evidence, guidance } = row;
  return `<details name="exercise" ${index === 0 ? "open" : ""}>
    <summary><span class="index">${String(index+1).padStart(2,"0")}</span>
      <strong>${escape(title)}</strong><span class="badge">${escape(priority)}</span></summary>
    <div class="grid">
      <section><h2>Latest unverified recap</h2>
        <p>${recap ? escape(recap) : "No recap available. Caller dialogue is excluded."}</p>
        <h2>AI consent</h2><p>${escape(permission)} · Outreach disabled</p>
      </section>
      <section><h2>What the rehearsal confirmed</h2><p>${escape(evidence)}</p>
        <p>No identity, booking or account verified.</p>
        <h2>Still unknown</h2>
        ${missing.length ? `<p>Missing ${escape(missing.join(", "))}.</p>` : ""}
        <p>${escape(gap)}</p>
      </section>
      <section class="next"><h2>Owner guidance</h2><p>${escape(guidance)}</p></section>
    </div>
  </details>`;
}

export function build() {
  const css = readFileSync(new URL("./review.css", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const hash = createHash("sha256").update(css).digest("base64");
  const rows = reviews();
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-${hash}'; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Eddy · Fictional caller review</title><style>${css}</style></head>
<body><main><header><strong>Eddy <span>/ Receptionist</span></strong><b>Offline · Read-only</b></header>
<div class="intro"><div><small>Owner rehearsal &nbsp; / &nbsp; Phase 6C</small>
<h1>Caller review</h1>
<p>Open a fictional call to review the current facts, remaining questions and recommended steps.</p></div>
<aside><strong>${rows.length} fictional exercises</strong><p>No CRM access, outreach or appointments. No audio or live callers.</p></aside></div>
<p class="boundary">Someone who knows Mike from another provider’s game remains a prospect. An earlier inquiry stays separate from active deals. Neither establishes a Teamtastic customer.</p>
${rows.map(exercise).join("\n")}
<footer>Scenario titles and guidance are written for practice. No personal details belong here. This standalone file has no sign-in and contains only invented examples.</footer>
</main></body></html>\n`;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const path = resolve(process.argv[2] || ".");
  const root = realpathSync(fileURLToPath(new URL("../../../", import.meta.url)));
  const folder = relative(root, realpathSync(dirname(path)));
  if (!path.endsWith(".html") || !(folder === ".." || folder.startsWith(".." + sep))) {
    throw Error("Choose a new .html file outside the project.");
  }
  writeFileSync(path, build(), { flag: "wx", mode: 0o600 });
}
