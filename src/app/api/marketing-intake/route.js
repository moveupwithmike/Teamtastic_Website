import { POST as capture } from "@/app/api/leads/route";
import { allowedMarketingOrigin } from "@/lib/marketing-intake-origins";

export function OPTIONS(request) {
  const origin = request.headers.get("origin");
  if (!allowedMarketingOrigin(origin)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: {
    "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST",
    "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin", "Cache-Control": "no-store",
  } });
}
export async function POST(request) {
  const origin = request.headers.get("origin");
  if (!allowedMarketingOrigin(origin)) return Response.json({ success: false, code: "ORIGIN_NOT_ALLOWED" }, { status: 403 });
  // CORS is not authentication: the shared capture handler still requires
  // Turnstile, field/source validation, rate limits and server-only authority.
  const response = await capture(request);
  response.headers.set("Access-Control-Allow-Origin", origin);
  response.headers.set("Vary", "Origin");
  response.headers.set("Cache-Control", "no-store");
  return response;
}
