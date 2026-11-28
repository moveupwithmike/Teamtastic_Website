import {
  authorizeServiceRole,
  authorizeWebhook,
  errorText,
  functionError,
  resolveInjectedSecretKey,
} from "../functions/_shared/runtime.ts";

function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }

Deno.test("authorizeWebhook rejects unsupported methods before reading secrets", async () => {
  const response = await authorizeWebhook(new Request("https://example.com", { method: "GET" }), "TEST_WEBHOOK_SECRET");
  assert(response?.status === 405, "expected method rejection");
});

Deno.test("authorizeWebhook rejects missing and incorrect credentials", async () => {
  Deno.env.set("TEST_WEBHOOK_SECRET", "expected-secret");
  try {
    const missing = await authorizeWebhook(new Request("https://example.com", { method: "POST" }), "TEST_WEBHOOK_SECRET");
    const wrong = await authorizeWebhook(new Request("https://example.com", {
      method: "POST", headers: { "x-webhook-secret": "wrong-secret" },
    }), "TEST_WEBHOOK_SECRET");
    assert(missing?.status === 401 && wrong?.status === 401, "expected unauthorized responses");
  } finally {
    Deno.env.delete("TEST_WEBHOOK_SECRET");
  }
});

Deno.test("authorizeWebhook accepts the configured credential", async () => {
  Deno.env.set("TEST_WEBHOOK_SECRET", "expected-secret");
  try {
    const response = await authorizeWebhook(new Request("https://example.com", {
      method: "POST", headers: { "x-webhook-secret": "expected-secret" },
    }), "TEST_WEBHOOK_SECRET");
    assert(response === null, "expected authorization to succeed");
  } finally {
    Deno.env.delete("TEST_WEBHOOK_SECRET");
  }
});

Deno.test("runtime error helpers preserve safe error information", async () => {
  assert(errorText({ message: "query failed", code: "PGRST123" }) === "query failed (code: PGRST123)", "expected error details");
  const response = functionError("service_failed", 503);
  assert(response.status === 503, "expected custom status");
  assert((await response.json()).error === "service_failed", "expected stable error code");
});

Deno.test("new named Supabase secret keys take precedence over the legacy key", () => {
  Deno.env.set("SUPABASE_SECRET_KEYS", JSON.stringify({ default: "sb_secret_modern" }));
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "legacy-service-role");
  try {
    assert(resolveInjectedSecretKey() === "sb_secret_modern", "expected modern secret key");
  } finally {
    Deno.env.delete("SUPABASE_SECRET_KEYS");
    Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
  }
});

Deno.test("service authorization accepts a modern key on apikey", async () => {
  Deno.env.set("SUPABASE_SECRET_KEYS", JSON.stringify({ default: "sb_secret_modern" }));
  try {
    const request = new Request("https://example.com", {
      method: "POST",
      headers: { apikey: "sb_secret_modern" },
    });
    assert(await authorizeServiceRole(request), "expected service authorization to succeed");
  } finally {
    Deno.env.delete("SUPABASE_SECRET_KEYS");
  }
});

Deno.test("named website authority works without admitting the retired legacy key", async () => {
  Deno.env.set("SUPABASE_SECRET_KEYS", JSON.stringify({ default: "sb_secret_edge", website: "sb_secret_website" }));
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "retired-legacy-key");
  const request = (key: string) => new Request("https://example.invalid", { method: "POST", headers: { apikey: key } });
  try {
    assert(await authorizeServiceRole(request("sb_secret_website")), "named website key was rejected");
    assert(!(await authorizeServiceRole(request("retired-legacy-key"))), "retired key was admitted");
    assert(!(await authorizeServiceRole(request("unknown-key"))), "unknown key was admitted");
  } finally {
    Deno.env.delete("SUPABASE_SECRET_KEYS"); Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
  }
});

// These checks use fake keys and never contact the database or email providers.
async function withServiceKeys(named: string | undefined, legacy: string | undefined, check: () => Promise<void>) {
  const names = ["SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"];
  const previous = names.map((name) => Deno.env.get(name));
  const values = [named, legacy];
  try {
    names.forEach((name, index) => values[index] === undefined ? Deno.env.delete(name) : Deno.env.set(name, values[index]!));
    await check();
  } finally {
    names.forEach((name, index) => previous[index] === undefined ? Deno.env.delete(name) : Deno.env.set(name, previous[index]!));
  }
}

const serviceRequest = (headers: Record<string, string> = {}) => new Request("https://example.invalid", { method: "POST", headers });

Deno.test("service authorization accepts each modern key using either supported header", async () => {
  await withServiceKeys(JSON.stringify({ default: "sb_secret_edge", website: " sb_secret_website " }), "retired", async () => {
    for (const key of ["sb_secret_edge", "sb_secret_website"]) {
      assert(await authorizeServiceRole(serviceRequest({ apikey: key })), "apikey rejected");
      assert(await authorizeServiceRole(serviceRequest({ authorization: `Bearer ${key}` })), "Bearer rejected");
    }
    assert(!(await authorizeServiceRole(serviceRequest())), "missing credentials admitted");
    assert(!(await authorizeServiceRole(serviceRequest({ apikey: "wrong", authorization: "Bearer sb_secret_edge" }))), "invalid explicit apikey bypassed");
  });
});

Deno.test("service authorization fails closed for malformed modern key configuration", async () => {
  await withServiceKeys("{invalid-json", "legacy", async () => {
    assert(!(await authorizeServiceRole(serviceRequest({ apikey: "legacy" }))), "malformed config fell back to legacy");
  });
});

Deno.test("service authorization supports a legacy-only installation", async () => {
  await withServiceKeys(undefined, " legacy-only ", async () => {
    assert(await authorizeServiceRole(serviceRequest({ apikey: "legacy-only" })), "legacy-only installation rejected");
    assert(!(await authorizeServiceRole(serviceRequest({ apikey: "unknown" }))), "unknown legacy key admitted");
  });
});

Deno.test("service authorization never admits empty or non-string key values", async () => {
  await withServiceKeys(JSON.stringify({ default: "sb_secret_edge", empty: "  ", object: {}, number: 123 }), "retired", async () => {
    for (const key of ["", "123", "[object Object]", "retired"]) {
      assert(!(await authorizeServiceRole(serviceRequest({ apikey: key }))), "invalid key admitted");
    }
  });
});
