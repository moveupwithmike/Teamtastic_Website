import { getOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { canPreview, loadRetentionPreview } from "@/lib/server/office/retention-preview";
import { rateLimited, hashKey } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

function reply(value, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

const bodyLimit = 512;

// A streamed request may omit Content-Length. Bound the bytes before parsing.
async function readSelection(request) {
  if (Number(request.headers.get("content-length")) > bodyLimit) return { status: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { status: 400 };
  try {
    const bytes = new Uint8Array(bodyLimit);
    let offset = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > bodyLimit) {
        void reader.cancel().catch(() => {});
        return { status: 413 };
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    const input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)));
    if (typeof input !== "string" || input.length > 350) return { status: 400 };
    return { input };
  } catch {
    return { status: 400 };
  } finally {
    reader.releaseLock();
  }
}

// POST keeps the opaque selection out of URLs. The database call is GET only.
export async function POST(request) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin ||
        request.headers.get("content-type") !== "application/json") return reply(null, 403);
    const user = await getOfficeUser();
    if (!user?.email || !canPreview(user)) return reply(null, 404);
    if (rateLimited(hashKey("retention-preview", user.id), { windowMs: 60000, max: 30 })) return reply(null, 429);
    const { input, status } = await readSelection(request);
    if (status) return reply(null, status);
    return reply(await loadRetentionPreview({ user, db: getSupabaseAdmin() }, input));
  } catch {
    return reply({ hold: "unavailable" }, 503);
  }
}
