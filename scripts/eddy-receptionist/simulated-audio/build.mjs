import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { corporateFaqs } from "../../../src/lib/corporate-faqs.js";
import { createCall } from "../conversation.mjs";
import { scenarios } from "../scenarios.mjs";
import { normalizeSpeech } from "./normalize.mjs";
import { makeLab } from "./engine.mjs";
import { casesFor, replay } from "./fixtures.mjs";
import { mount } from "./screen.mjs";

export function build() {
  const template=readFileSync(new URL("./screen.html",import.meta.url),"utf8");
  const args=[createCall,corporateFaqs,normalizeSpeech,makeLab,casesFor,scenarios,replay];
  const source=args.map(arg=>typeof arg==="function"?String(arg):JSON.stringify(arg).replaceAll("<","\\u003c"));
  const code='"use strict";('+mount+')(document,'+source.join(",")+');';
  if (/<\/script/i.test(code)) throw Error("Unexpected markup in script");
  const hash=createHash("sha256").update(code).digest("base64");
  return template.replace("__HASH__",hash).replace("__CODE__",()=>code);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if (!process.argv[2]?.endsWith(".html")) throw Error("Supply a new .html output path outside the site");
  writeFileSync(process.argv[2],build(),{flag:"wx"});
}
