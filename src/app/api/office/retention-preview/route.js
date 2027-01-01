import { getOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { canPreview, loadRetentionPreview } from "@/lib/server/office/retention-preview";
import { rateLimited, hashKey } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

function reply(value, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

// POST keeps the opaque selection out of URLs. The database call is GET only.
export async function POST(request) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin ||
        request.headers.get("content-type") !== "application/json") return reply(null, 403);
    const user = await getOfficeUser();
    if (!user?.email || !canPreview(user)) return reply(null, 404);
    if (rateLimited(hashKey("retention-preview", user.id), { windowMs: 60000, max: 30 })) return reply(null, 429);
    if (Number(request.headers.get("content-length")) > 512) return reply(null, 413);
    const input = await request.json().catch(() => null);
    if (typeof input !== "string" || input.length > 350) return reply(null, 400);
    return reply(await loadRetentionPreview({ user, db: getSupabaseAdmin() }, input));
  } catch {
    return reply({ hold: "unavailable" }, 503);
  }
}
