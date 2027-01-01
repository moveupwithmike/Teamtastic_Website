import { parse } from "parse5";
import { EVENTS_ORIGIN } from "@/lib/events-seo";
import { priorityPages, searchKnownPaths } from "./search-pages";

const inspectEndpoint = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
const publicPaths = new Set(searchKnownPaths);
const urlFor = path => EVENTS_ORIGIN + path;

export async function readPublicPage(path, fetchImpl, deadline) {
  if (!publicPaths.has(path) && !["/sitemap.xml", "/robots.txt"].includes(path)) throw new Error("invalid_path");
  const response = await fetchImpl(urlFor(path), {
    cache: "no-store", redirect: "manual", signal: AbortSignal.any([deadline, AbortSignal.timeout(6500)]),
  });
  if (response.status !== 200) throw new Error("HTTP " + response.status);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > 2_000_000) throw new Error("page_too_large");
    chunks.push(chunk);
  }
  return { html: Buffer.concat(chunks).toString("utf8"), robots: response.headers.get("x-robots-tag") || "" };
}

export function pageSignals(path, html, robots = "") {
  const issues = [], links = new Set(), fields = new Set(), titles = [], descriptions = [], headings = [], canonicals = [];
  function content(node) {
    if (["script", "style", "svg", "template"].includes(node.tagName)) return "";
    return node.value ?? (node.childNodes || []).map(content).join(" ").replace(/\s+/g," ").trim();
  }
  let articleText = "";
  function visit(node) {
    const tag = node.tagName;
    const attrs = Object.fromEntries((node.attrs || []).map(({name,value}) => [name,value]));
    if (tag === "title") titles.push(content(node));
    if (tag === "h1") headings.push(content(node));
    if (tag === "article" || (tag === "main" && !articleText)) articleText = content(node);
    if (tag === "meta" && attrs.name === "description") descriptions.push(attrs.content);
    if (tag === "meta" && /^(robots|googlebot)$/i.test(attrs.name)) robots += " " + attrs.content;
    if (tag === "link" && attrs.rel === "canonical") canonicals.push(attrs.href);
    if (tag === "script" && attrs.type === "application/ld+json") {
      try { JSON.parse(node.childNodes[0].value); } catch { issues.push("Invalid JSON-LD"); }
    }
    if (tag === "input" || tag === "select") fields.add(attrs.name);
    if (tag === "a" && attrs.href) {
      try {
        const link = new URL(attrs.href, urlFor(path));
        if (link.origin === EVENTS_ORIGIN) links.add(link.pathname);
      } catch { issues.push("Malformed link"); }
    }
    for (const child of node.childNodes || []) visit(child);
  }
  visit(parse(html));
  if (/\b(noindex|none)\b/i.test(robots)) issues.push("Indexing blocked by page directive");
  const canonical = path === "/" && canonicals[0] === EVENTS_ORIGIN ? urlFor("/") : canonicals[0];
  if (canonicals.length !== 1 || canonical !== urlFor(path)) issues.push("Check canonical URL");
  for (const [name, values] of Object.entries({title:titles, description:descriptions, H1:headings})) {
    if (values.length !== 1 || !values[0]?.trim()) issues.push("Check " + name);
  }
  if (["/game-show", "/virtual-team-building"].includes(path) &&
      !["name", "email", "teamSize"].every(name => fields.has(name))) issues.push("Check inquiry form fields");
  if (links.has("/games/zoom-in")) issues.push("Link directly to /games/zoom-in-image");
  return { title: titles[0]?.slice(0, 200), issues, links, articleText: articleText.slice(0, 9000) };
}

export async function sourceCopy(path, fetchImpl = fetch) {
  const { html } = await readPublicPage(path, fetchImpl, AbortSignal.timeout(7000));
  const text = pageSignals(path, html).articleText;
  if (!text) throw new Error("source_unavailable");
  return text;
}

export async function inspectPage(path, site, headers, fetchImpl, deadline) {
  if (!publicPaths.has(path) || !["sc-domain:teamtastic.events", EVENTS_ORIGIN + "/"].includes(site)) {
    return { state: "unknown", reason: "Check www property access" };
  }
  const response = await fetchImpl(inspectEndpoint, {
    method: "POST", headers, redirect: "error", cache: "no-store",
    body: JSON.stringify({ inspectionUrl: urlFor(path), siteUrl: site, languageCode: "en-US" }),
    signal: AbortSignal.any([deadline, AbortSignal.timeout(8500)]),
  });
  if (!response.ok) return { state: "unknown", reason: "Inspection HTTP " + response.status };
  const report = (await response.json()).inspectionResult?.indexStatusResult;
  if (!report?.verdict || !["PASS","FAIL","NEUTRAL","PARTIAL"].includes(report.verdict)) {
    return { state: "unknown", reason: "No Google verdict" };
  }
  const reason = report.coverageState || report.verdict;
  const state = report.verdict === "PASS" ? "indexed"
    : /^Discovered - currently not indexed/i.test(reason) ? "discovered"
    : /^Crawled - currently not indexed/i.test(reason) ? "crawled"
    : report.verdict === "PARTIAL" ? "unknown" : "excluded";
  return { state, reason, lastCrawl: report.lastCrawlTime, canonical: report.googleCanonical };
}

async function pool(paths, task, deadline) {
  let next = 0;
  await Promise.all(Array.from({length: 4}, async () => {
    while (!deadline.aborted && next < paths.length) await task(paths[next++]);
  }));
}

export async function monitorSearch({ site, headers, fetchImpl = fetch, now, previous = [], budget = 50000 }) {
  const deadline = AbortSignal.timeout(budget);
  const paths = [...new Set([...priorityPages, ...searchKnownPaths])].filter(path => publicPaths.has(path));
  const old = new Map(previous.map(row => [row.path, row]));
  const checks = new Map();
  const inspections = new Map();
  const issues = [];
  const incoming = new Set(), titles = new Map();
  // Inspect sales pages daily. Oldest first for the rest so missed days
  // never strand one group of pages. Every result has its own timestamp.
  const inspectPaths = [...paths].sort((a,b) => {
    const ageKey = path => priorityPages.includes(path) ? -1 : Date.parse(old.get(path)?.checkedAt) || 0;
    return ageKey(a) - ageKey(b);
  }).slice(0, priorityPages.length + 20);
  await Promise.all([
    readPublicPage("/sitemap.xml", fetchImpl, deadline).then(({html}) => {
      const urls = new Set(Array.from(html.matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1].trim()));
      if ([...urls].some(url => !paths.some(path => urlFor(path) === url))) issues.push("Live sitemap has unexpected URLs");
      for (const path of paths) if (!urls.has(urlFor(path))) issues.push("Missing from live sitemap — " + path);
    }).catch(() => issues.push("Sitemap unavailable")),
    readPublicPage("/robots.txt", fetchImpl, deadline).then(({html}) => {
      if (!html.includes(urlFor("/sitemap.xml")) || /^disallow:\s*\S/im.test(html)) issues.push("Review robots.txt rules and sitemap");
    }).catch(() => issues.push("robots.txt unavailable")),
    pool(paths, async path => {
      try {
        const {html, robots} = await readPublicPage(path, fetchImpl, deadline);
        const page = pageSignals(path, html, robots);
        for (const link of page.links) if (link !== path) incoming.add(link);
        if (page.title) {
          const matches = titles.get(page.title) || [];
          matches.push(path);
          titles.set(page.title, matches);
        }
        checks.set(path, page.issues);
      } catch (error) {
        checks.set(path, [/^HTTP \d{3}$/.test(error.message) ? error.message : "Page check unavailable"]);
      }
    }, deadline),
    pool(inspectPaths, async path => {
      try { inspections.set(path, await inspectPage(path, site, headers, fetchImpl, deadline)); }
      catch { inspections.set(path, {state:"unknown", reason:"Inspection unavailable"}); }
    }, deadline),
  ]);
  for (const group of titles.values()) {
    if (group.length > 1) for (const path of group) checks.get(path).push("Duplicate title with " + group.find(p => p !== path));
  }
  const rows = paths.map(path => {
    const pageIssues = checks.get(path) || ["Check timed out"];
    const current = inspections.get(path);
    const last = old.get(path);
    const fresh = last && now.getTime() - Date.parse(last.checkedAt) <= 7 * 86400000 && Date.parse(last.checkedAt) <= now.getTime();
    const index = current || (fresh ? last.index : null) || {state:"unknown",reason:"Awaiting inspection"};
    if (index.canonical && index.canonical !== urlFor(path)) pageIssues.push("Google chose another canonical");
    if (!incoming.has(path) && checks.size === paths.length) pageIssues.push("No incoming link seen");
    return { path, issues:pageIssues, index, checkedAt:current ? now.toISOString() : last?.checkedAt || null };
  });
  return { rows, issues, inspected: inspections.size, checked: checks.size };
}

export function monitorSummary(monitor) {
  if (!monitor?.rows) return null;
  const rows = monitor.rows;
  return {
    total: rows.length, indexed: rows.filter(r => r.index.state === "indexed").length,
    unknown: rows.filter(r => r.index.state === "unknown").length,
    issues: monitor.issues.slice(0,4), pagesWithIssues: rows.filter(r => r.issues.length).length,
    priority: rows.filter(r => priorityPages.includes(r.path)),
  };
}
