import { keywordReport, type Store } from "./handler.ts";

const env = (name: string) => Deno.env.get(name);
async function database(path: string, method: string, payload: object) {
  const named = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}");
  const keys = Object.values(named);
  const key = named.default || (keys.length === 1 && keys[0]);
  if (typeof key !== "string" || !key.startsWith("sb_secret_")) {
    throw Error("database unavailable");
  }
  const response = await fetch(env("SUPABASE_URL") + "/rest/v1/" + path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw Error("database unavailable");
  return response.json();
}
const store: Store = {
  claim: () => database("rpc/claim_eddy_keyword_report", "POST", {}),
  async save(day, results) {
    const rows = await database(
      "eddy_keyword_days?report_day=eq." + encodeURIComponent(day) +
        "&results=is.null&select=report_day",
      "PATCH",
      { results },
    );
    if (rows?.length !== 1) throw Error("report unavailable");
  },
};
Deno.serve((req) => keywordReport(req, env, store));
