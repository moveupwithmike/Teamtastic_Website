"use server";

import { STARTER_GAME_SHOW, isStarterGameShowPlayerCount } from "@/lib/pricing";
import { sendViaResend } from "@/lib/server/email";
import { getOfficeUser } from "@/lib/server/office-auth";
import { hashKey, rateLimited } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { clean, optionalIsoDate } from "@/lib/server/validation";
import { gameShowConfirmationEmail } from "../../../../../../supabase/functions/_shared/game-show-confirmation";

const fail = (message) => ({ success: false, message });

export async function sendGameShowTestConfirmation(payload) {
  const user = await getOfficeUser();
  if (!user?.email) return fail("Sign in to Teamtastic Office to send a test confirmation.");

  const submissionId = payload?.submissionId;
  const name = clean(payload?.name, 120);
  const date = optionalIsoDate(payload?.preferredEventDate);
  const players = clean(payload?.teamSize, 80);
  if (typeof submissionId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(submissionId)) {
    return fail("Reload this form and try again.");
  }
  if (!name || !date || !isStarterGameShowPlayerCount(players)) {
    return fail(`Enter a name, a valid event date, and a group size of 1–${STARTER_GAME_SHOW.maxPlayers} players.`);
  }

  if (rateLimited(hashKey("game-show-confirmation-test", user.id))) {
    return fail("Too many test emails. Wait a few minutes and try again.");
  }
  const from = process.env.RESEND_FROM_EMAIL;
  if (!from || !process.env.RESEND_API_KEY) return fail("Confirmation email delivery is unavailable.");

  const recipient = user.email.trim().toLowerCase();
  const idempotencyKey = `game-show-test/${hashKey(JSON.stringify([user.id, recipient, submissionId, name, date, players]))}`;
  const result = await sendViaResend(getSupabaseAdmin(), {
    ...gameShowConfirmationEmail({ name, date, players }),
    messageType: "inbound_confirmation",
    recipient,
    from,
    idempotencyKey,
  });
  if (!result.reserved) return fail("Confirmation email settings blocked the test send.");
  if (!result.sent) return fail("The email provider could not send your test confirmation. Please try again.");
  return { success: true };
}
