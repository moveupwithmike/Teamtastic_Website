// @vitest-environment node
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const { getOfficeUser, getSupabaseAdmin } = vi.hoisted(() => ({ getOfficeUser: vi.fn(), getSupabaseAdmin: vi.fn() }));
import { retentionTiming } from "@/lib/server/office/retention-timing";
import { previewHandle } from "@/lib/server/office/retention-preview";
import { POST } from "./route";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/office-auth", () => ({ getOfficeUser }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin }));

const user = { id: "owner", email: "owner@example.invalid" };
const labels = { person: "Avery Nguyen", company: "Example", prospect: "private-id", interest: "Trivia" };
const asOf = "2027-08-17T04:00:00Z";
const id = "11111111-2222-4444-8888-111111111111";
const customer = { id, kind: "customer", due: "2027-03-15T18:00:00Z", ready: "2027-03-15T18:00:00Z",
  events: [{ zone: "America/New_York", completed: "2026-12-15T18:00:00Z", category: "holiday" }], hold: null };
const loss = { kind: "lost", id, lost: "2026-12-15T18:00:00Z", due: customer.due, hold: null };
const origin = "https://office.example.invalid";
const rpc = vi.fn();
/** @param {typeof customer | typeof loss} [row] */
function snapshot(row = customer, time = asOf) {
  return { version: 1, asOf: time, total: 1, lostDays: 90, rows: [row] };
}
/** @param {typeof customer | typeof loss} [row] */
function handle(row = customer, time = asOf) {
  return previewHandle(user, retentionTiming(snapshot(row, time))[0], labels, time);
}
function check(token, site = origin) {
  return POST(new Request(origin + "/api/office/retention-preview", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: site }, body: JSON.stringify(token),
  }));
}
function evidence(override = {}) {
  rpc.mockResolvedValue({ data: { ...labels, timing: snapshot(), decision: "verified",
    notes: "private notes", email: "secret@example.invalid", ...override } });
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(asOf));
  for (const name of ["EDDY_SALES_BRIEF", "EDDY_RETENTION"]) {
    vi.stubEnv(name + "_ENABLED", "true");
    vi.stubEnv(name + "_OWNER_ID", user.id);
  }
  vi.stubEnv("EDDY_RETENTION_PREVIEW_ENABLED", "true");
  vi.stubEnv("EDDY_RETENTION_PREVIEW_KEY", randomBytes(32).toString("hex"));
  vi.mocked(getOfficeUser).mockResolvedValue(user);
  vi.mocked(getSupabaseAdmin).mockReturnValue({ rpc });
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("unexpected external request"); }));
  evidence();
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("rechecks one source and returns only ephemeral copy at the Eastern window boundary", async () => {
  const token = handle();
  expect(token).not.toContain(id);
  const response = await check(token);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(rpc.mock.calls).toEqual([["get_eddy_retention_preview",
    { reviewer: "owner", purpose: "customer", source_key: id }, { get: true }]]);
  const result = await response.json();
  expect(Object.keys(result).sort()).toEqual(["basis","body","subject","why"]);
  expect(result.body).toMatch(/Hi Avery,[\s\S]*December 15, 2026[\s\S]*holiday gathering[\s\S]*Trivia/);
  expect(JSON.stringify(result)).not.toMatch(/@|private|approved|sent|guarantee/);
  evidence({ decision: "permission" });
  expect(await (await check(token)).json()).toEqual({ hold: "permission" });
});
it("keeps a closed loss distinct from a completed booking", async () => {
  evidence({ timing: snapshot(loss) });
  const result = await (await check(handle(loss))).json();
  expect(result.body).toContain("Is Trivia");
  expect(result.body).not.toMatch(/booked|again|last|choosing|worked together|following up|hosted/i);
  expect(result.basis).toMatch(/Closed-lost/);
});
it("does not offer early, held or deferred reviews", () => {
  vi.setSystemTime(new Date(Date.parse(asOf) - 1));
  expect(handle(customer, new Date().toISOString())).toBeNull();
  expect(handle({ ...customer, hold: "concern" })).toBeNull();
  expect(handle({ ...loss, due: "2027-08-18T12:00:00Z" })).toBeNull();
});
it("blocks cross-origin, signed-out, anonymous and other Office accounts before privileged access", async () => {
  const token = handle();
  expect((await check(token, "https://wrong.example.invalid")).status).toBe(403);
  for (const identity of [null, { ...user, is_anonymous: true }, { ...user, id: "other" }]) {
    vi.mocked(getOfficeUser).mockResolvedValueOnce(identity);
    expect((await check(token)).status).toBe(404);
  }
  expect(getSupabaseAdmin).not.toHaveBeenCalled();
});
it.each(["EDDY_RETENTION_PREVIEW_ENABLED", "EDDY_RETENTION_PREVIEW_KEY", "EDDY_SALES_BRIEF_OWNER_ID",
  "EDDY_RETENTION_OWNER_ID", "EDDY_RETENTION_ENABLED", "EDDY_SALES_BRIEF_ENABLED"])("requires %s", async variable => {
  const token = handle();
  vi.stubEnv(variable, undefined);
  expect(handle()).toBeNull();
  expect((await check(token)).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});
it("rejects spoofed inputs, altered handles and expired handles before reading evidence", async () => {
  const token = handle();
  expect((await check({ token, approved: true, person: "Fake" })).status).toBe(400);
  const altered = (token[0] === "x" ? "y" : "x") + token.slice(1);
  expect(await (await check(altered)).json()).toEqual({ hold: "changed" });
  vi.advanceTimersByTime(300001);
  expect(await (await check(token)).json()).toEqual({ hold: "changed" });
  expect(rpc).not.toHaveBeenCalled();
});
it("never produces copy from changed evidence or unsafe history", async () => {
  const token = handle();
  for (const changed of [{ prospect: "other" }, { person: "Other" }, { interest: "Other" },
    { timing: snapshot({ ...customer, hold: "contact" }) }, { timing: snapshot(loss) },
    { timing: { ...snapshot(), total: 2 } }, { timing: snapshot(customer, "2027-08-18T00:00:00Z") },
    { decision: "unexpected" }, { decision: "mailbox" }, { decision: "history" }, { decision: "competing" }]) {
    evidence(changed);
    expect(await (await check(token)).json()).toEqual({ hold: expect.any(String) });
  }
  rpc.mockRejectedValueOnce(Error("private"));
  expect(await (await check(token)).json()).toEqual({ hold: "unavailable" });
});

it.each(["EDDY_RETENTION_OWNER_ID", "EDDY_SALES_BRIEF_OWNER_ID"])(
  "keeps preview unavailable when %s belongs to a different pilot owner", async key => {
    const token = handle();
    vi.stubEnv(key, "other");
    expect(handle()).toBeNull();
    const response = await check(token);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  }
);

it("enforces the body limit even when no Content-Length is supplied", async () => {
  const body = JSON.stringify(handle()).padEnd(513);
  const request = new Request(origin + "/api/office/retention-preview", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body,
  });
  expect(request.headers.has("content-length")).toBe(false);
  const response = await POST(request);
  expect(response.status).toBe(413);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(getSupabaseAdmin).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it.each([[512, 200], [513, 413]])("counts all %i bytes across request chunks", async (length, status) => {
  const text = JSON.stringify(handle()).padEnd(length);
  const body = new ReadableStream({
    start(controller) {
      for (const part of [text.slice(0, 64), text.slice(64, 512), text.slice(512)]) {
        if (part) controller.enqueue(new TextEncoder().encode(part));
      }
      controller.close();
    },
  });
  const init = { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body, duplex: "half" };
  const response = await POST(new Request(origin + "/api/office/retention-preview", init));
  expect(response.status).toBe(status);
  expect(rpc).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
});

it("rechecks a held person's permission on every request, even with the same handle",async()=>{
  const token=handle();
  for (const decision of ["verified","permission","history","identity"]) {
    evidence({ decision });
    const result=await (await check(token)).json();
    if (decision==="verified") expect(result.body).toContain("Hi Avery");
    else expect(result).toEqual({hold:decision});
  }
  expect(rpc).toHaveBeenCalledTimes(4);
});
it("suppresses preview evidence from the future or exactly one minute old",()=>{
  for(const offset of [1000,-60000]) {
    expect(handle(customer,new Date(Date.parse(asOf)+offset).toISOString())).toBeNull();
  }
});
it("closes a planning window at Eastern midnight while the owner is reading",async()=>{
  const last="2027-09-17T03:59:59Z";
  vi.setSystemTime(new Date(last));
  const token=handle(customer,last);
  expect(token).toBeTruthy();
  evidence({timing:snapshot(customer,last)});
  vi.setSystemTime(new Date(Date.parse(last)+1000));
  expect(await (await check(token)).json()).toEqual({hold:"changed"});
});
