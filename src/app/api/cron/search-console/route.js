import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { syncSearchConsole } from "@/lib/server/office/search-console";
import { searchKnownPaths } from "@/lib/server/office/search-pages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ success: false, reason: "cron_not_configured" }, { status: 503 });
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + secret);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return NextResponse.json({ success: false, reason: "unauthorized" }, { status: 401 });
  }
  const result = await syncSearchConsole(getSupabaseAdmin(), { knownPaths: searchKnownPaths });
  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}
