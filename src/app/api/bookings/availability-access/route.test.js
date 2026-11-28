// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AVAILABILITY_COOKIE, validAvailabilityAccess } from "@/lib/server/availability-access";
import { NextRequest } from "next/server";
const verifyTurnstile = vi.fn();
vi.mock("@/lib/server/turnstile", () => ({ verifyTurnstile: (...args) => verifyTurnstile(...args) }));

async function postAccess(body, headers = {}) {
  const { POST } = await import("./route.js");
  const request = new NextRequest("https://teamtastic.com/api/bookings/availability-access", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return POST(request);
}

describe("availability access", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    verifyTurnstile.mockReset();
    verifyTurnstile.mockImplementation((token) => Promise.resolve(token === "development-bypass"));
    process.env = { ...originalEnv };
    delete process.env.TURNSTILE_SECRET_KEY; // enables the development-bypass path
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("rejects when bot verification fails", async () => {
    const response = await postAccess(
      { turnstileToken: "not-the-bypass-token" },
      { "x-forwarded-for": "203.0.113.21" },
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.reason).toBe("bot_verification_failed");
  });

  it("rate-limits repeated attempts from the same IP", async () => {
    const ip = `203.0.113.${22 + Math.floor(Math.random() * 50)}`;
    let last;
    for (let i = 0; i < 6; i += 1) {
      last = await postAccess({ turnstileToken: "development-bypass" }, { "x-forwarded-for": ip });
    }
    expect(last.status).toBe(429);
  });

  it("issues a signed, httpOnly access cookie scoped to the availability endpoint", async () => {
    const response = await postAccess(
      { turnstileToken: "development-bypass" },
      { "x-forwarded-for": "203.0.113.30" },
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.success).toBe(true);

    const cookie = response.cookies.get(AVAILABILITY_COOKIE);
    expect(cookie).toBeTruthy();
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("lax");
    expect(cookie.path).toBe("/api/bookings");
    expect(cookie.maxAge).toBe(15 * 60);
    expect(validAvailabilityAccess(cookie.value)).toBe(true);
  });

  it("returns 503 when bot verification is unavailable", async () => {
    verifyTurnstile.mockRejectedValueOnce(new Error("network down"));
    const response = await postAccess({ turnstileToken: "token" }, { "x-forwarded-for": "203.0.113.99" });
    expect(response.status).toBe(503);
    expect((await response.json()).reason).toBe("verification_unavailable");
  });

  it("checks and reuses a valid session across 14 dates without more challenges or extending it", async () => {
    const first = await postAccess({ turnstileToken: "development-bypass" }, { "x-forwarded-for": "203.0.113.120" });
    const headers = { Cookie: `${AVAILABILITY_COOKIE}=${first.cookies.get(AVAILABILITY_COOKIE).value}`, "x-forwarded-for": "203.0.113.120" };
    const { GET } = await import("./route.js");
    for (let i = 0; i < 14; i++) {
      const response = await GET(new NextRequest("https://teamtastic.com/api/bookings/availability-access", { headers }));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect((await postAccess({}, headers)).status).toBe(200);
    }
    expect(verifyTurnstile).toHaveBeenCalledTimes(1);
  });

  it("does not grant access from a forged, expired or future session", async () => {
    const { GET } = await import("./route.js");
    const { createAvailabilityAccess } = await import("@/lib/server/availability-access");
    const clock = vi.spyOn(Date, "now");
    const now = 1800000000000;
    clock.mockReturnValue(now - 16 * 60 * 1000); const expired = createAvailabilityAccess();
    clock.mockReturnValue(now + 60000); const future = createAvailabilityAccess();
    clock.mockReturnValue(now);
    try {
      for (const value of ["forged", expired, future]) {
        expect((await GET(new NextRequest("https://teamtastic.com/api/bookings/availability-access", { headers: { Cookie: `${AVAILABILITY_COOKIE}=${value}` } }))).status).toBe(403);
      }
      const response = await postAccess({ turnstileToken: "wrong" }, { Cookie: `${AVAILABILITY_COOKIE}=${expired}`, "x-forwarded-for": "203.0.113.121" });
      expect(response.status).toBe(400);
      expect(verifyTurnstile).toHaveBeenCalledTimes(1);
    } finally { clock.mockRestore(); }
  });
});
