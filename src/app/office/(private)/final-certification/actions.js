"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOfficeUser } from "@/lib/server/office-auth";

async function ownerMailCheck(form, operation) {
  const user = await requireOfficeUser();
  const certificationId = String(form.get("id") || "");
  let success = false;
  if (user.email === "accendollc@gmail.com" && /^[0-9a-f-]{36}$/i.test(certificationId)) {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/run-email-certification`, {
        method: "POST", headers: { "Content-Type": "application/json", apikey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY },
        body: JSON.stringify({ certificationId, operation }), signal: AbortSignal.timeout(30000),
      });
      const result = await response.json();
      success = response.ok && (operation === "owner_inbox_send" ? result.sent === true : result.reply_received === true);
    } catch { /* Stable private failure; no provider credentials or errors reach the browser. */ }
  }
  revalidatePath("/office/final-certification");
  redirect(`/office/final-certification?${success ? "success" : "error"}=${operation}`);
}
export async function sendOwnerLaunchTest(form) { return ownerMailCheck(form, "owner_inbox_send"); }
export async function checkOwnerLaunchReply(form) { return ownerMailCheck(form, "owner_reply_check"); }
