import { NextResponse } from "next/server";
import { verifyTurnstile } from "@/lib/server/turnstile";
import { hashKey, RATE_LIMIT_TIERS, rateLimited } from "@/lib/server/rate-limit";
import { AVAILABILITY_COOKIE, createAvailabilityAccess, validAvailabilityAccess } from "@/lib/server/availability-access";

function accessIsValid(request) {
  return validAvailabilityAccess(request.cookies.get(AVAILABILITY_COOKIE)?.value);
}

export async function GET(request) {
  const success = accessIsValid(request);
  return NextResponse.json({ success }, { status: success ? 200 : 403, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request) {
  // Reuse the fixed-lifetime session; browsing must not consume challenge attempts.
  if (accessIsValid(request)) return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  const body = await request.json().catch(() => ({}));
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  const key = hashKey("availability-access", ip);
  if (rateLimited(key, RATE_LIMIT_TIERS.standard)) {
    return NextResponse.json({ success: false, reason: "rate_limited" }, { status: 429, headers: { "Retry-After": "600", "Cache-Control": "no-store" } });
  }
  try {
    if (!(await verifyTurnstile(String(body.turnstileToken || "").slice(0, 2048), ip))) {
      return NextResponse.json({ success: false, reason: "bot_verification_failed" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ success: false, reason: "verification_unavailable" }, { status: 503 });
  }
  const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(AVAILABILITY_COOKIE, createAvailabilityAccess(), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/api/bookings", maxAge: 15 * 60,
  });
  return response;
}
