import "server-only";
import { createPrivateKey, sign } from "node:crypto";
import { STARTER_GAME_SHOW } from "@/lib/pricing";

const buyer = /\b(book|hire|host(ed)?|affordable|budget|under|costs?|prices?|pricing|packages?|providers?|companies|services?|quote)\b/i;
const relevant = /team|work|office|corporate|holiday|trivia|game|party|ice\s*breaker|remote|virtual|family|birthday|reunion/i;
export function eligibleQuery(query) {
  return typeof query === "string" && query.length <= 180 && relevant.test(query)
    && !/team[\s-]*tastic|@|https?:|www\.|[\r\n<>]|\d{7}/i.test(query);
}

export function rankKeywords(rows) {
  return rows.filter(r => eligibleQuery(r.query) && r.impressions >= (buyer.test(r.query) ? 1 : 10))
    .map(r => ({
      ...r, intent: buyer.test(r.query) ? "Buying" : "Planning",
      score: (buyer.test(r.query) ? 50 : 0) + Math.min(25, Math.log2(1 + r.impressions) * 4)
        + (r.position <= 20 ? 10 : 0) + (r.clicks === 0 ? 5 : 0),
    })).sort((a,b) => b.score - a.score || b.impressions - a.impressions);
}

export const topicSeeds = [
  "hosted virtual game show for small teams",
  "affordable virtual team building for " + STARTER_GAME_SHOW.maxPlayers + " people",
  "corporate virtual trivia host",
  "Spanish speaking virtual team building host",
  "remote team social on a budget",
];

// No Search Console token, user data or provider routing comes from the caller.
// The server signs one operation and the edge verifies it before claiming quota.
export async function discoverKeywords(env, fetchImpl) {
  if (env.EDDY_KEYWORD_PLANNER_ENABLED !== "true") return {status:"off",ideas:[]};
  const secret = env.EDDY_KEYWORD_SIGNING_KEY;
  const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const origin = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  if (!secret || !publishable || !origin || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin)) {
    return {status:"configuration missing",ideas:[]};
  }
  try {
    const key = createPrivateKey({key:Buffer.from(secret,"base64"),format:"der",type:"pkcs8"});
    const stamp = String(Date.now());
    const signature = sign(null,Buffer.from("seo-keyword-ideas:v1:"+stamp),key).toString("base64");
    const result = await fetchImpl(origin + "/functions/v1/seo-keyword-ideas", {
      method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(40000),
      headers:{apikey:publishable,"x-eddy-time":stamp,"x-eddy-signature":signature},
    });
    if (!result.ok) return {status:"connection HTTP " + result.status,ideas:[]};
    const data = await result.json();
    if (data.status !== "ready") {
      const status = ["configuration missing","authorization failed","rate limited","paused"].includes(data.status)
        || /^HTTP \d{3}( · [A-Z_]{3,60})?$/.test(data.status) ? data.status : "unavailable";
      return {status,ideas:[]};
    }
    const ideas = (data.results || []).filter(row => eligibleQuery(row.text)).map(row => ({
      query:row.text, intent:buyer.test(row.text) ? "Buying" : "Planning",
      searches:row.keywordIdeaMetrics?.avgMonthlySearches ?? null,
      adCompetition:row.keywordIdeaMetrics?.competition || "Unknown",
    })).sort((a,b) => Number(b.intent === "Buying") - Number(a.intent === "Buying") || Number(b.searches) - Number(a.searches));
    return {status:"ready", ideas:ideas.slice(0,12)};
  } catch { return {status:"unavailable", ideas:[]}; }
}
