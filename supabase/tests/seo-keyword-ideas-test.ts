import {
  keywordReport,
  type Store,
} from "../functions/seo-keyword-ideas/handler.ts";

function check(
  condition: unknown,
  message = "assertion failed",
): asserts condition {
  if (!condition) throw Error(message);
}
const b64 = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)));
async function fixture() {
  const keys = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  check("publicKey" in keys);
  const signer = keys.privateKey;
  const publicKey = b64(await crypto.subtle.exportKey("spki", keys.publicKey));
  const settings: Record<string, string> = {
    EDDY_KEYWORD_VERIFY_KEY: publicKey,
    GOOGLE_ADS_CUSTOMER_ID: "1234567890",
    GOOGLE_MARKETING_CLIENT_ID: "test-client",
    GOOGLE_MARKETING_CLIENT_SECRET: "test-secret",
    GOOGLE_MARKETING_REFRESH_TOKEN: "test-refresh",
  };
  async function request(
    { suffix = "", body = "", method = "POST", age = 0 } = {},
  ) {
    const stamp = String(Date.now() - age);
    const sig = await crypto.subtle.sign(
      "Ed25519",
      signer,
      new TextEncoder().encode("seo-keyword-ideas:v1:" + stamp),
    );
    return new Request("https://example.test/seo-keyword-ideas" + suffix, {
      method,
      body: body || undefined,
      headers: { "x-eddy-time": stamp, "x-eddy-signature": b64(sig) },
    });
  }
  const calls: string[] = [];
  const provider: typeof fetch = async (input, init) => {
    calls.push(String(input));
    check(init?.method === "POST" && init.redirect === "error");
    if (String(input) === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "test-access" });
    }
    check(
      String(input) ===
        "https://googleads.googleapis.com/v25/customers/1234567890:generateKeywordIdeas",
    );
    const body = JSON.parse(String(init.body));
    check(
      Object.keys(body).sort().join(",") ===
        "geoTargetConstants,keywordPlanNetwork,keywordSeed,language,pageSize",
    );
    return Response.json({
      results: [{
        text: "virtual trivia",
        keywordIdeaMetrics: {
          avgMonthlySearches: "100",
          competition: "LOW",
          extra: "test-secret",
        },
      }],
      token: "test-access",
    });
  };
  let claims = 0;
  const store: Store = {
    claim: async () => {
      claims++;
      return { status: "reserved", day: "2026-12-30" };
    },
    save: async () => {},
  };
  return {
    request,
    store,
    calls,
    claims: () => claims,
    run: (req: Request) =>
      keywordReport(req, (n) => settings[n], store, provider),
  };
}

Deno.test("no campaign, budget, billing, or arbitrary operation can be requested, even with a valid signature", async () => {
  const f = await fixture();
  for (
    const operation of [
      "campaigns:mutate",
      "campaignBudgets:mutate",
      "billingSetups:mutate",
      "googleAds:search",
      "customers:listAccessibleCustomers",
    ]
  ) {
    for (
      const options of [{ suffix: "/" + operation }, {
        suffix: "?path=" + operation,
      }, { body: JSON.stringify({ operation, operations: [{ update: {} }] }) }]
    ) {
      check((await f.run(await f.request(options))).status === 401);
    }
  }
  for (
    const options of [{ method: "DELETE" }, { method: "PATCH" }, {
      age: 120000,
    }, { age: -120000 }]
  ) check((await f.run(await f.request(options))).status === 401);
  const wrong = await fixture();
  check((await f.run(await wrong.request())).status === 401);
  check(
    (await f.run(
      new Request("https://example.test/seo-keyword-ideas", { method: "POST" }),
    )).status === 401,
  );
  check(f.claims() === 0 && f.calls.length === 0);
});
Deno.test("only token refresh and fixed idea/volume lookup are sent, with no secrets in the result", async () => {
  const f = await fixture();
  const result = await (await f.run(await f.request())).text();
  check(
    JSON.parse(result).results[0].keywordIdeaMetrics.avgMonthlySearches ===
      "100",
  );
  check(!result.includes("test-"));
  check(f.claims() === 1 && f.calls.length === 2);
});
Deno.test("a cap, pause, cache hit or database failure never reaches Google", async () => {
  const f = await fixture();
  for (const status of ["paused", "rate limited", "ready"]) {
    f.store.claim = async () => ({ status, results: [] });
    check((await (await f.run(await f.request())).json()).status === status);
  }
  f.store.claim = async () => {
    throw Error("test-secret");
  };
  const result = await f.run(await f.request());
  check(
    result.status === 503 && !(await result.text()).includes("test-secret"),
  );
  check(f.calls.length === 0);
});
