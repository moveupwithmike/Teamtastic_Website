type Env = (name: string) => string | undefined;
type Idea = {
  text?: unknown;
  keywordIdeaMetrics?: { avgMonthlySearches?: unknown; competition?: unknown };
};
type Claim = { status: string; day?: string; results?: Idea[] };
export type Store = {
  claim: () => Promise<Claim>;
  save: (day: string, results: Idea[]) => Promise<void>;
};

const seeds = [
  "hosted virtual game show for small teams",
  "virtual team building activities",
  "virtual corporate entertainment",
  "corporate virtual trivia host",
  "virtual icebreaker games",
  "remote team social on a budget",
];
const encode = (value: string) => new TextEncoder().encode(value);
const decode = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function account(value?: string) {
  const raw = value?.trim() || "";
  return /^(?:\d{10}|\d{3}-\d{3}-\d{4})$/.test(raw)
    ? raw.replaceAll("-", "")
    : "";
}

async function signed(req: Request, env: Env) {
  const url = new URL(req.url);
  if (
    req.method !== "POST" || url.search ||
    !["/seo-keyword-ideas", "/functions/v1/seo-keyword-ideas"].includes(
      url.pathname,
    )
  ) return false;
  const timestamp = req.headers.get("x-eddy-time") || "";
  const signature = req.headers.get("x-eddy-signature") || "";
  const key = env("EDDY_KEYWORD_VERIFY_KEY");
  if (
    !key || !/^\d{13}$/.test(timestamp) ||
    Math.abs(Date.now() - Number(timestamp)) > 45000 || signature.length !== 88
  ) return false;
  const pub = await crypto.subtle.importKey(
    "spki",
    decode(key),
    "Ed25519",
    false,
    ["verify"],
  );
  if (
    !await crypto.subtle.verify(
      "Ed25519",
      pub,
      decode(signature),
      encode("seo-keyword-ideas:v1:" + timestamp),
    )
  ) return false;
  // A zero-length POST may still have a ReadableStream in the edge runtime.
  return !req.body || (await req.body.getReader().read()).done;
}

function reduce(rows: Idea[]) {
  return rows.slice(0, 100).filter((row) =>
    typeof row.text === "string" && row.text.length <= 180
  ).map((row) => {
    const m = row.keywordIdeaMetrics;
    const count = String(m?.avgMonthlySearches ?? "");
    const competition = String(m?.competition ?? "");
    return {
      text: row.text,
      keywordIdeaMetrics: {
        avgMonthlySearches: /^\d{1,14}$/.test(count) ? count : null,
        competition: ["HIGH", "MEDIUM", "LOW"].includes(competition)
          ? competition
          : "Unknown",
      },
    };
  });
}

const reply = (status: string, code = 200, results: Idea[] = []) =>
  Response.json({ status, results }, {
    status: code,
    headers: { "Cache-Control": "no-store" },
  });

// No generic proxy, Google Ads SDK, account lookup or request-defined parameters.
// The only Ads operation is generateKeywordIdeas, which includes monthly volume.
export async function keywordReport(
  req: Request,
  env: Env,
  store: Store,
  send: typeof fetch = fetch,
) {
  try {
    if (!await signed(req, env)) return reply("unauthorized", 401);
  } catch {
    return reply("unauthorized", 401);
  }
  try {
    const customer = account(env("GOOGLE_ADS_CUSTOMER_ID"));
    const manager = env("GOOGLE_ADS_LOGIN_CUSTOMER_ID")?.trim();
    const client_id = env("GOOGLE_MARKETING_CLIENT_ID")?.trim();
    const client_secret = env("GOOGLE_MARKETING_CLIENT_SECRET")?.trim();
    const refresh_token = env("GOOGLE_MARKETING_REFRESH_TOKEN")?.trim();
    if (
      !customer || (manager && !account(manager)) || !client_id ||
      !client_secret || !refresh_token
    ) return reply("configuration missing");
    const claim = await store.claim();
    if (claim.status === "ready" && Array.isArray(claim.results)) {
      return reply("ready", 200, reduce(claim.results));
    }
    if (claim.status === "paused" || claim.status === "rate limited") {
      return reply(claim.status);
    }
    if (
      claim.status !== "reserved" || !claim.day ||
      !/^\d{4}-\d{2}-\d{2}$/.test(claim.day)
    ) return reply("quota unavailable", 503);
    const oauth = await send("https://oauth2.googleapis.com/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        client_id,
        client_secret,
        refresh_token,
        grant_type: "refresh_token",
      }),
    });
    if (!oauth.ok) return reply("authorization failed");
    const token = (await oauth.json()).access_token;
    if (typeof token !== "string" || !token) {
      return reply("authorization failed");
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    };
    if (manager) headers["login-customer-id"] = account(manager);
    const response = await send(
      "https://googleads.googleapis.com/v25/customers/" + customer +
        ":generateKeywordIdeas",
      {
        method: "POST",
        redirect: "error",
        headers,
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          language: "languageConstants/1000",
          geoTargetConstants: ["geoTargetConstants/2840"],
          keywordPlanNetwork: "GOOGLE_SEARCH",
          keywordSeed: { keywords: seeds },
          pageSize: 100,
        }),
      },
    );
    if (!response.ok) {
      const error = (await response.json().catch(() => null))?.error;
      const detail = error?.details?.find((d: { errors?: unknown[] }) =>
        d.errors?.length
      );
      const reason = Object.values(detail?.errors?.[0]?.errorCode || {})[0] ||
        error?.details?.[0]?.reason;
      const allowed = [
        "DEVELOPER_TOKEN_NOT_APPROVED",
        "DEVELOPER_TOKEN_PROHIBITED",
        "USER_PERMISSION_DENIED",
        "ACCESS_TOKEN_SCOPE_INSUFFICIENT",
        "PROJECT_DISABLED",
        "CUSTOMER_NOT_ENABLED",
        "RESOURCE_EXHAUSTED",
        "PERMISSION_DENIED",
        "PROJECT_NOT_APPROVED",
        "ACCESS_LEVEL_NOT_APPROVED",
        "ACTION_NOT_PERMITTED",
      ];
      return reply(
        "HTTP " + response.status +
          (typeof reason === "string" && allowed.includes(reason)
            ? " · " + reason
            : ""),
      );
    }
    const data = await response.json();
    const results = reduce(data.results ?? []);
    await store.save(claim.day, results);
    return reply("ready", 200, results);
  } catch {
    // Never forward or log upstream responses, credentials, or exception text.
    return reply("unavailable", 503);
  }
}
