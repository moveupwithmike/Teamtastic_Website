import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { createCall } from "./conversation.mjs";
import { runScenario, scenarios } from "./scenarios.mjs";
import { mount } from "./screen.mjs";
import { corporateFaqs } from "../../src/lib/corporate-faqs.js";

// Only local, versioned inputs go into the offline artifact. No env or CRM reads.
export function build() {
  const template=readFileSync(new URL("./screen.html",import.meta.url),"utf8");
  const literal=data=>JSON.stringify(data).replaceAll("<","\\u003c");
  const code='"use strict";('+mount+')(document,'+createCall+','+literal(scenarios)+','+
    runScenario+','+literal(corporateFaqs)+');';
  if (/<\/script/i.test(code)) throw Error("Unexpected markup in script");
  const hash=createHash("sha256").update(code).digest("base64");
  return template.replace("__HASH__",hash).replace("__CODE__",()=>code);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if (!process.argv[2]?.endsWith(".html")) throw Error("Supply a new .html output path outside the site");
  writeFileSync(process.argv[2],build(),{flag:"wx"});
}
