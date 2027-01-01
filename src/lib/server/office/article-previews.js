import "server-only";
import { createHash } from "node:crypto";
import { parse } from "parse5";
import { canSeeMarketing } from "./connected-marketing";
import { searchOwner, validateCopy } from "./search-drafts";
import { readPublicPage, pageSignals } from "./search-monitor";
import { searchKnownPaths } from "./search-pages";
import { buildTrackedUrl } from "./social-shared";

const normalize = value => value.replace(/\s+/gu, " ").trim();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Compare the complete approved text, not just a matching title or live slug.
// Unsupported markup is deliberately held for manual verification.
function publishedCopy(html, copy) {
  const articles = [], headings = [], descriptions = [], bodies = [];
  function text(node) {
    const attrs = Object.fromEntries((node.attrs || []).map(a => [a.name,a.value]));
    if (["script","style","template","svg","noscript"].includes(node.tagName) ||
        "hidden" in attrs || attrs["aria-hidden"] === "true") return "";
    if (node.tagName === "meta" && attrs.name === "description") descriptions.push(attrs.content);
    const value = node.value ?? (node.childNodes || []).map(text).join(" ");
    if (node.tagName === "article") articles.push(normalize(value));
    if (node.tagName === "h1") headings.push(normalize(value));
    if ("data-eddy-copy" in attrs) bodies.push(normalize(value));
    return value;
  }
  text(parse(html));
  const body = normalize(copy.body.replace(/^\s*(?:#{1,6}|[-*+]|\d+\.)\s+/gm, "")
    .replace(/\[([^\]]+)\]\(\/[^)]*\)/g, "$1").replace(/\*\*|__|`/g, ""));
  const heading = normalize(copy.title);
  if (!body || articles.length !== 1 || headings.length !== 1 || headings[0] !== heading ||
      descriptions.length !== 1 || descriptions[0] !== copy.description) return false;
  if (bodies.length) return bodies.length === 1 && bodies[0] === body && articles[0].includes(body);
  return articles[0] === body || articles[0] === heading + " " + body;
}

async function preview(row, email, fetchImpl, deadline) {
  const topic = row.search_content_suggestions;
  const path = topic?.target_path;
  if (row.status !== "approved" || row.decided_by?.toLowerCase() !== email || !uuid.test(row.revision) ||
      !(Date.parse(row.decided_at) <= Date.now()) || !["proposed","approved"].includes(topic?.status) ||
      !/^\/blog\/[a-z0-9-]+$/.test(path) || !searchKnownPaths.includes(path)) return null;
  const copy = validateCopy(row);
  if (/@|[\u0000-\u001F]/.test(copy.title + copy.description)) return null;
  const { html, robots } = await readPublicPage(path, fetchImpl, deadline);
  if (pageSignals(path, html, robots).issues.length || !publishedCopy(html, copy)) return null;
  const version = createHash("sha256").update(JSON.stringify([path,row.revision,copy])).digest("hex").slice(0,24);
  const { title, description } = copy;
  const channels = [
    ["linkedin", "LinkedIn", title + "\n\n" + description + "\n\nRead the guide"],
    ["newsletter", "Newsletter", "Subject: " + title + "\n\n" + description + "\n\nExplore the Teamtastic guide"],
    ["partner", "Partner", "A resource for your event organizers\n\n" + title + "\n" + description + "\n\nShare the guide"],
  ].map(([channel,label,text]) => ({
    label, text, url: buildTrackedUrl({ channel, targetPage:path, campaign:"article_" + version,
      content: channel + "-" + version }),
  }));
  return { title, path, version, channels };
}

export async function loadArticlePreviews({ db, user }, fetchImpl = fetch) {
  if (!canSeeMarketing(user) || process.env.EDDY_MARKETING_ARTICLES_ENABLED !== "true" || !searchOwner(user)) return null;
  try {
    // A scheduled topic can still be proposed when the owner approves the final copy.
    const { data, error } = await db.from("search_blog_drafts")
      .select("revision,title,description,body,status,decided_at,decided_by,search_content_suggestions!inner(target_path,status)")
      .eq("status","approved").like("search_content_suggestions.target_path","/blog/%")
      .order("decided_at",{ascending:false}).limit(5);
    if (error || !Array.isArray(data) || data.length > 5) return { ready:false };
    const seen = new Set();
    const deadline = AbortSignal.timeout(7000);
    const results = await Promise.all(data.map(async row => {
      const path = row.search_content_suggestions?.target_path;
      if (seen.has(path)) return null;
      seen.add(path);
      return preview(row, user.email.trim().toLowerCase(), fetchImpl, deadline).catch(() => null);
    }));
    const articles = results.filter(Boolean);
    return { ready:true, articles, held: data.length - articles.length };
  } catch {
    return { ready:false };
  }
}
