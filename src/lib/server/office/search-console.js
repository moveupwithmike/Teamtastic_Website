import { createHash } from "node:crypto";

import { monitorSearch } from "./search-monitor";
import { rankKeywords, discoverKeywords } from "./search-keywords";

const API = "https://www.googleapis.com/webmasters/v3";
const SITE_HOSTS = new Set(["teamtastic.events", "www.teamtastic.events"]);
const PAGE_SIZE = 25000;

export function searchPagePath(value) {
  try {
    const url = new URL(value, "https://www.teamtastic.events");
    return url.protocol === "https:" && SITE_HOSTS.has(url.hostname)
      ? url.pathname.replace(/\/+$/, "") || "/" : null;
  } catch { return null; }
}

export function searchWindow(now = new Date()) {
  // Search Console dates use Pacific time. Leave three days for finalized data.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const end = new Date(today + "T12:00:00Z");
  end.setUTCDate(end.getUTCDate() - 3);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 27);
  return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
}

function combineCanonicalRows(rows) {
  const combined = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.page, row.query]);
    const current = combined.get(key);
    if (!current) {
      combined.set(key, { ...row });
      continue;
    }
    const impressions = current.impressions + row.impressions;
    current.position = impressions ? (current.position * current.impressions + row.position * row.impressions) / impressions : 0;
    current.clicks += row.clicks;
    current.impressions = impressions;
    current.ctr = impressions ? current.clicks / impressions : 0;
  }
  return [...combined.values()];
}

export async function fetchSearchConsole({ env = process.env, fetchImpl = fetch, now = new Date(), monitor = false, previous = [], started = Date.now() } = {}) {
  const site = env.GOOGLE_SEARCH_CONSOLE_SITE_URL?.trim();
  const clientId = env.GOOGLE_MARKETING_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_MARKETING_CLIENT_SECRET?.trim();
  const refreshToken = env.GOOGLE_MARKETING_REFRESH_TOKEN?.trim();
  if (!site || !clientId || !clientSecret || !refreshToken) throw new Error("google_marketing_credentials_missing");
  if (site !== "sc-domain:teamtastic.events" && !/^https:\/\/(www\.)?teamtastic\.events\/$/.test(site)) {
    throw new Error("search_property_mismatch");
  }
  const tokenResponse = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST", redirect:"error", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(15000),
  });
  const token = await tokenResponse.json();
  if (!tokenResponse.ok || !token.access_token) {
    const known = ["invalid_client", "invalid_grant", "unauthorized_client"].includes(token.error) ? token.error : tokenResponse.status;
    throw new Error("google_marketing_token_" + known);
  }
  const headers = { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json" };
  const sitesResponse = await fetchImpl(API + "/sites", { headers, redirect:"error", signal: AbortSignal.timeout(15000) });
  const sites = await sitesResponse.json();
  if (!sitesResponse.ok) throw new Error("search_console_sites_" + sitesResponse.status);
  const property = sites.siteEntry?.find((item) => item.siteUrl === site && item.permissionLevel !== "siteUnverifiedUser");
  if (!property) throw new Error("search_property_access_missing");
  const window = searchWindow(now);
  // Keep authenticated provider requests separate from anonymous HTML reads.
  const checks = monitor ? Promise.all([
    monitorSearch({site, headers, fetchImpl, now, previous, budget: Math.max(1, 80000 - (Date.now() - started))})
      .catch(() => null),
    discoverKeywords(env, fetchImpl),
  ]) : null;
  async function query(dimensions) {
    const rows = [];
    for (let startRow = 0; startRow < 100000; startRow += PAGE_SIZE) {
      const response = await fetchImpl(API + "/sites/" + encodeURIComponent(site) + "/searchAnalytics/query", {
        method: "POST", redirect:"error", headers,
        body: JSON.stringify({ ...window, dimensions, type: "web", dataState: "final", rowLimit: PAGE_SIZE, startRow }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error("search_console_query_" + response.status);
      rows.push(...(data.rows || []));
      if ((data.rows || []).length < PAGE_SIZE) return { rows, truncated: false };
    }
    return { rows, truncated: true };
  }
  // Fetch page totals separately because anonymized searches are absent from query rows.
  const [searches, pages] = await Promise.all([query(["query", "page"]), query(["page"])]);
  const topQueries = searches.rows.map((row) => ({
    query: row.keys[0], page: searchPagePath(row.keys[1]), clicks: row.clicks,
    impressions: row.impressions, ctr: row.ctr, position: row.position,
  })).filter((row) => row.page);
  const [seo, planner] = checks ? await checks : [null, null];
  return {
    ...(monitor ? {seo, planner} : {}),
    property: site, permission: property.permissionLevel, ...window, lookback_days: 28,
    top_queries: combineCanonicalRows(topQueries),
    pages: combineCanonicalRows(pages.rows.map((row) => ({
      page: searchPagePath(row.keys[0]), clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position,
    })).filter((row) => row.page)),
    truncated: searches.truncated || pages.truncated,
  };
}

const STOP_WORDS = new Set(["the", "for", "a", "and", "of", "to", "in", "with", "best", "how", "what"]);
function words(value) {
  return value.toLowerCase()
    .replace(/\bice\s*breakers?\b/g, "icebreaker")
    .replace(/\b(online|remote)\b/g, "virtual")
    .replace(/\b(organize|organise|planning)\b/g, "plan")
    .replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
    .map((word) => word.endsWith("s") ? word.slice(0, -1) : word);
}

export function searchSuggestions(metrics, knownPaths = []) {
  const paths = new Set(knownPaths);
  const ranked = rankKeywords(metrics.top_queries || []).filter(row => searchPagePath(row.page) &&
    (row.page === "/" || !paths.size || paths.has(row.page)) && !["/privacy","/terms","/cancellation-policy"].includes(row.page));
  const suggestions = new Map();
  for (const row of ranked) {
    const queryWords = words(row.query);
    const preferred = /ice\s*breaker/i.test(row.query) ? "/blog/virtual-icebreaker-games"
      : row.page.startsWith("/blog/") ? row.page
      : /game show/i.test(row.query) && row.intent === "Buying" ? "/game-show"
      : row.page === "/pricing" ? "/pricing" : null;
    const matchingPath = paths.has(preferred) ? preferred : knownPaths.find((path) => queryWords.length > 0 &&
      queryWords.filter((word) => words(path.replaceAll("-", " ")).includes(word)).length / queryWords.length >= 0.75);
    const kind = row.position > 15 && !matchingPath ? "article" : "update";
    const slug = row.query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100).replace(/-$/,"");
    if (!slug) continue;
    const targetPath = kind === "article" ? "/blog/" + slug : matchingPath || row.page;
    if (kind === "article" && paths.has(targetPath)) continue;
    const key = kind + ":" + targetPath;
    if (suggestions.has(key)) continue;
    const title = kind === "article" ? "Article idea — " + row.query : "Update " + targetPath + " for “" + row.query + "”";
    const brief = [
      "Target search — " + row.query,
      kind === "article" ? "Propose an article that directly answers this search. Check the existing content before creating a new page." : "Review the current page against this search and improve the sections that leave the buyer's question unanswered.",
      "Lead with a clear answer, followed by relevant Teamtastic examples and practical planning details.",
      "Cover group size, hosting format, timing, and pricing only where those details are verified and relevant.",
      "Include a useful FAQ and links to the closest existing Teamtastic guide and event page.",
      "Offer a clear next step to check event availability or book a 15-minute planning call.",
      "Verify all product claims and prices before preparing final copy.",
    ].join("\n\n");
    suggestions.set(key, {
      fingerprint: createHash("sha256").update("search-console-v1:" + key).digest("hex"),
      kind, title, target_path: targetPath, query: row.query, brief,
      evidence: { source: "google_search_console", property: metrics.property, start_date: metrics.startDate, end_date: metrics.endDate,
        intent: row.intent, query: row.query, ranking_page: row.page, clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position },
    });
    if (suggestions.size >= 12) break;
  }
  return [...suggestions.values()];
}

export async function syncSearchConsole(db, { env = process.env, fetchImpl = fetch, now = new Date(), knownPaths = [] } = {}) {
  const { data: config, error: configError } = await db.from("system_config").select("master_enabled,marketing_reporting_sync_enabled").eq("id", true).single();
  if (configError) throw new Error("search_config_unavailable");
  if (!config.master_enabled || !config.marketing_reporting_sync_enabled) return { ok: true, skipped: true };
  const snapshotDate = now.toISOString().slice(0, 10);
  try {
    const started = Date.now();
    const { data: last } = await db.from("marketing_performance_snapshots").select("metrics->seo")
      .eq("platform", "google_search_console").is("error", null).order("fetched_at", {ascending:false}).limit(1).maybeSingle();
    const metrics = await fetchSearchConsole({ env, fetchImpl, now, started, monitor:true, previous:last?.seo?.rows || [] });
    const { error } = await db.from("marketing_performance_snapshots").upsert({
      platform: "google_search_console", snapshot_date: snapshotDate, metrics, fetched_at: now.toISOString(), error: null,
    }, { onConflict: "platform,snapshot_date" });
    if (error) throw new Error("search_snapshot_save_failed");
    const suggestions = searchSuggestions(metrics, knownPaths);
    if (suggestions.length) {
      const { error: suggestionError } = await db.from("search_content_suggestions").upsert(suggestions, { onConflict: "fingerprint", ignoreDuplicates: true });
      if (suggestionError) throw new Error("search_suggestions_save_failed");
    }
    return { ok: true, inspected: metrics.seo?.inspected ?? 0, pages: metrics.pages.length, queries: metrics.top_queries.length, suggestions: suggestions.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const reason = /^(?:google_marketing_credentials_missing|google_marketing_token_(?:invalid_client|invalid_grant|unauthorized_client|\d{3})|search_(?:property_(?:mismatch|access_missing)|console_(?:sites|query)_\d{3}|(?:snapshot|suggestions)_save_failed))$/.test(message)
      ? message : "search_sync_failed";
    // Keep the last successful snapshot, including a success from earlier today.
    await db.from("agent_log").insert({ agent_name: "search-console", action: "sync", outcome: "failed", decision: { snapshot_date: snapshotDate }, error: reason });
    return { ok: false, reason };
  }
}

export function searchSnapshotIsStale(fetchedAt) {
  const fetched = Date.parse(fetchedAt);
  const now = Date.now();
  return !Number.isFinite(fetched) || fetched > now || now - fetched > 48 * 60 * 60 * 1000;
}
