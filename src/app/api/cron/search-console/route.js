import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { syncSearchConsole } from "@/lib/server/office/search-console";
import { searchKnownPaths } from "@/lib/server/office/search-pages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

export async function GET(request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ success: false, reason: "cron_not_configured" }, { status: 503 });
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + secret);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return NextResponse.json({ success: false, reason: "unauthorized" }, { status: 401 });
  }
  const db = getSupabaseAdmin();
  const result = await syncSearchConsole(db, { knownPaths: searchKnownPaths });
  if (result.ok && !result.skipped && process.env.EDDY_SEO_WEEKLY_DRAFTS === "true") {
    const { weeklySearchDraft } = await import("@/lib/server/office/search-drafts");
    const outcome = await weeklySearchDraft(db, {runtimeToken:request.headers.get("x-vercel-oidc-token") || ""})
      .catch(() => "schedule_failed");
    const failed = !["written","already_scheduled","conflict"].includes(outcome);
    if (failed || outcome === "written") {
      await db.from("agent_log").insert({agent_name:"search-drafts",action:"weekly_draft",
        outcome:failed ? "failed" : "completed",decision:{result:outcome}});
    }
    return NextResponse.json({...result, draft:outcome}, {status:failed ? 503 : 200});
  }
  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}
