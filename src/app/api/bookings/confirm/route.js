import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { createCalendarEvent, deleteCalendarEvent } from "@/lib/server/google-calendar";
import { createZoomMeeting, cancelZoomMeeting } from "@/lib/server/zoom";
import { bookingCalendarIsFree } from "@/lib/server/booking-calendar";
import { validTimeZone } from "@/lib/server/booking-time";
import { verifyTurnstile } from "@/lib/server/turnstile";
import { hashKey, rateLimited } from "@/lib/server/rate-limit";
import { sendViaResend } from "@/lib/server/email";
import { clean } from "@/lib/server/validation";

export const runtime = "nodejs";

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

function fail(status, reason) {
  return NextResponse.json({ success: false, reason }, { status });
}

const REASON_STATUS = {
  master_kill_switch: 503,
  native_booking_disabled: 503,
  calendar_not_connected: 503,
  zoom_not_connected: 503,
  invalid_email: 400,
  invalid_name: 400,
  booking_type_unavailable: 404,
  minimum_notice: 409,
  outside_booking_horizon: 409,
  daily_limit: 409,
  slot_unavailable: 409,
  request_already_used: 409,
};

function siteOrigin() {
  return process.env.NEXT_PUBLIC_SITE_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://www.teamtastic.events");
}

async function recordBookingIssue(supabase, { bookingId, prospectId, operation, title, description, source }) {
  try {
    const { error } = await supabase.from("tasks").insert({
      prospect_id: prospectId || null, title, description, priority: "urgent",
      due_at: new Date().toISOString(), source,
      fingerprint: `booking:confirmation:${bookingId}:${operation}`,
    });
    if (error && error.code !== "23505") throw error;
  } catch (error) {
    // Alert storage must never interrupt the remaining provider cleanup.
    console.error("Booking recovery task could not be saved", { bookingId, operation, code: error?.code || "task_write_failed" });
  }
}

async function logCleanupFailure(supabase, { bookingId, prospectId, name, email, operation, error, resourceId }) {
  console.error("Booking rollback cleanup failed", { bookingId, operation, message: error?.message || String(error) });
  await recordBookingIssue(supabase, {
    bookingId, prospectId, operation, source: "native_booking_cleanup_failure",
    title: `Booking cleanup failed to complete: ${name}`,
    description: `${operation.replaceAll("_", " ")} failed for ${email}. Booking ${bookingId}; resource ${resourceId || "unknown"}. Verify manually whether the resource is still active.`,
  });
}

async function releaseHold(supabase, { bookingId, prospectId, name, email, reason }) {
  try {
    const { error } = await supabase.rpc("fail_booking_hold", { p_booking_id: bookingId, p_error: reason });
    if (error) throw error;
  } catch (error) {
    await logCleanupFailure(supabase, { bookingId, prospectId, name, email, operation: "release_booking_hold", error, resourceId: bookingId });
  }
}

async function sendConfirmationEmail(supabase, { booking, bookingType, joinUrl, manageToken }) {
  const whenText = new Intl.DateTimeFormat("en-US", {
    timeZone: booking.visitor_timezone, dateStyle: "full", timeStyle: "short",
  }).format(new Date(booking.starts_at));
  const manageUrl = manageToken ? new URL(`/book/manage/${manageToken}`, siteOrigin()).toString() : null;

  const bodyLines = [
    `Hi ${booking.name},`,
    "",
    `You're booked for a ${bookingType.name} with Teamtastic.`,
    "",
    `When: ${whenText} (${booking.visitor_timezone.replaceAll("_", " ")})`,
    joinUrl ? `Join link: ${joinUrl}` : null,
    "",
    "A calendar invite is on its way from Google Calendar with these same details.",
    "",
    "Come with your team in mind — we'll map out the rest together. Your team brings the people. We bring the experience.",
    "",
    manageUrl ? `Need to reschedule or cancel? ${manageUrl}` : "Need to change anything? Just reply to this email.",
    "",
    "Michael",
  ].filter((line) => line !== null).join("\n");

  const subject = `Confirmed: ${bookingType.name} with Teamtastic`;
  const { reserved, sent, providerMessageId } = await sendViaResend(supabase, {
    messageType: "booking",
    recipient: booking.email,
    subject,
    text: bodyLines,
    idempotencyKey: `booking-confirm/${booking.id}`,
  });
  if (!reserved) return { sent: false };

  try {
    const { error } = await supabase.from("messages").insert({
    prospect_id: booking.prospect_id,
    direction: "outbound",
    message_type: "booking",
    provider: "resend",
    provider_message_id: providerMessageId,
    from_address: process.env.RESEND_FROM_EMAIL || "",
    to_addresses: [booking.email],
    subject,
    body_text: bodyLines,
    status: sent ? "sent" : "failed",
    sent_at: sent ? new Date().toISOString() : null,
  });
    if (error) throw error;
  } catch {
    await recordBookingIssue(supabase, { bookingId: booking.id, prospectId: booking.prospect_id, operation: "record_confirmation_email", source: "native_booking_email_failure", title: "Booking email receipt needs review", description: `Booking ${booking.id}: email provider accepted=${sent}; message record could not be saved. Verify provider receipt before resending.` });
  }
  return { sent };

}

export async function POST(request) {
  let body;
  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 10_000) return fail(413, "payload_too_large");
    body = await request.json();
  } catch {
    return fail(400, "invalid_json");
  }

  const bookingTypeSlug = clean(body.bookingTypeSlug, 80) || "intro-call-15";
  const name = clean(body.name, 120);
  const email = clean(body.email, 254).toLowerCase();
  const company = clean(body.company, 160);
  const visitorTimezone = clean(body.visitorTimezone, 100);
  const startsAt = clean(body.startsAt, 40);
  const submissionId = /^[0-9a-f-]{36}$/i.test(clean(body.submissionId, 36)) ? clean(body.submissionId, 36) : null;
  const source = clean(body.source, 80) || "book_page";
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";

  if (!name || !validEmail(email) || !validTimeZone(visitorTimezone) || Number.isNaN(Date.parse(startsAt))) {
    return fail(400, "invalid_request");
  }

  const rateKey = hashKey(ip, email);
  if (rateLimited(rateKey)) return fail(429, "rate_limited");

  try {
    if (!(await verifyTurnstile(clean(body.turnstileToken, 2048), ip))) {
      return fail(400, "bot_verification_failed");
    }
  } catch {
    return fail(503, "verification_unavailable");
  }

  const supabase = getSupabaseAdmin();
  const manageToken = randomBytes(32).toString("base64url");
  const manageTokenHash = hashKey(manageToken);

  const { data: holdResult, error: holdError } = await supabase.rpc("hold_booking_slot", {
    p_booking_type_slug: bookingTypeSlug,
    p_name: name,
    p_email: email,
    p_company: company || null,
    p_visitor_timezone: visitorTimezone,
    p_starts_at: new Date(startsAt).toISOString(),
    p_submission_id: submissionId,
    p_source: source,
    p_context: {},
    p_manage_token_hash: manageTokenHash,
  });
  if (holdError) {
    console.error("hold_booking_slot failed", { code: holdError.code });
    return fail(503, "booking_service_unavailable");
  }
  if (!holdResult?.held) {
    return fail(REASON_STATUS[holdResult?.reason] || 409, holdResult?.reason || "slot_unavailable");
  }

  const bookingId = holdResult.booking_id;
  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .select("id,name,email,visitor_timezone,starts_at,ends_at,blocked_starts_at,blocked_ends_at,prospect_id")
    .eq("id", bookingId)
    .single();
  const { data: bookingType, error: typeError } = await supabase
    .from("booking_types")
    .select("name,zoom_enabled,duration_minutes")
    .eq("slug", bookingTypeSlug)
    .single();
  const { data: settings } = await supabase
    .from("booking_settings")
    .select("owner_timezone,google_calendar_id")
    .eq("id", true)
    .single();
  if (bookingError || typeError || !booking || !bookingType || !settings) {
    await releaseHold(supabase, { bookingId, prospectId: booking?.prospect_id, name, email, reason: "booking_lookup_failed" });
    return fail(503, "booking_service_unavailable");
  }

  const ownerTimezone = settings.owner_timezone;
  const calendarId = settings.google_calendar_id || "primary";
  let calendarFree;
  try { calendarFree = await bookingCalendarIsFree({ booking, calendarId, ownerTimezone }); }
  catch {
    await releaseHold(supabase, { bookingId, prospectId: booking.prospect_id, name, email, reason: "calendar_recheck_failed" });
    return fail(503, "availability_unavailable");
  }
  if (!calendarFree) {
    await releaseHold(supabase, { bookingId, prospectId: booking.prospect_id, name, email, reason: "calendar_slot_busy" });
    return fail(409, "slot_unavailable");
  }
  let zoomMeetingId = null;
  let zoomJoinUrl = null;
  let googleEventId = null;

  try {
    if (bookingType.zoom_enabled) {
      const zoomHostEmail = process.env.ZOOM_HOST_EMAIL || process.env.INTERNAL_NOTIFICATION_EMAIL;
      const meeting = await createZoomMeeting({
        topic: `${bookingType.name} — ${name}`,
        startsAt: new Date(booking.starts_at).toISOString(),
        durationMinutes: bookingType.duration_minutes,
        timezone: ownerTimezone,
        hostEmail: zoomHostEmail,
      });
      zoomMeetingId = meeting.meetingId;
      zoomJoinUrl = meeting.joinUrl;
    }
  } catch (error) {
    await releaseHold(supabase, { bookingId, prospectId: booking.prospect_id, name, email, reason: String(error?.message || error) });
    await recordBookingIssue(supabase, { bookingId, prospectId: booking.prospect_id, operation: "zoom_creation", title: `Booking failed to confirm: ${name}`, description: `Zoom creation failed for booking ${bookingId}. Reach out to ${email} to confirm the call.`, source: "native_booking_failure" });
    return fail(502, "zoom_meeting_failed");
  }

  try {
    const event = await createCalendarEvent({
      calendarId,
      summary: `${bookingType.name}: Teamtastic + ${name}`,
      description: [
        company ? `Company: ${company}` : null,
        zoomJoinUrl ? `Zoom: ${zoomJoinUrl}` : null,
      ].filter(Boolean).join("\n"),
      startsAt: new Date(booking.starts_at).toISOString(),
      endsAt: new Date(booking.ends_at).toISOString(),
      timeZone: ownerTimezone,
      attendeeEmail: email,
      attendeeName: name,
    });
    googleEventId = event.eventId;
  } catch (error) {
    if (zoomMeetingId) {
      await cancelZoomMeeting(zoomMeetingId).catch((cleanupError) => logCleanupFailure(supabase, {
        bookingId, prospectId: booking.prospect_id, name, email, error: cleanupError,
        operation: "cancel_zoom_after_calendar_failure", resourceId: zoomMeetingId,
      }));
    }
    await releaseHold(supabase, { bookingId, prospectId: booking.prospect_id, name, email, reason: String(error?.message || error) });
    await recordBookingIssue(supabase, { bookingId, prospectId: booking.prospect_id, operation: "calendar_event_creation", title: `Booking failed to confirm: ${name}`, description: `Calendar event creation failed for booking ${bookingId}. Reach out to ${email} to confirm the call.`, source: "native_booking_failure" });
    return fail(502, "calendar_event_failed");
  }

  let confirmed;
  let confirmError;
  try {
  ({ data: confirmed, error: confirmError } = await supabase
    .from("bookings")
    .update({
      status: "confirmed",
      confirmed_at: new Date().toISOString(),
      google_event_id: googleEventId,
      zoom_meeting_id: zoomMeetingId,
      zoom_join_url: zoomJoinUrl,
    })
    .eq("id", bookingId)
    .eq("status", "held")
    .select("id,starts_at,ends_at,visitor_timezone,zoom_join_url")
    .maybeSingle());
  } catch (error) { confirmError = error; }
  if (confirmError || !confirmed) {
    console.error("Booking confirmation was not saved", { bookingId, code: confirmError?.code || "hold_not_updated" });
    // Fence a late held->confirmed write before deleting provider resources.
    // fail_booking_hold only changes held rows; a committed confirmation survives it.
    await releaseHold(supabase, { bookingId, prospectId: booking.prospect_id, name, email, reason: "confirm_write_failed" });
    let saved;
    let readError;
    try {
      ({ data: saved, error: readError } = await supabase.from("bookings")
        .select("id,status,starts_at,ends_at,visitor_timezone,google_event_id,zoom_meeting_id,zoom_join_url")
        .eq("id", bookingId).maybeSingle());
    } catch (error) { readError = error; }
    if (!readError && saved?.status === "confirmed" && saved.google_event_id === googleEventId && saved.zoom_meeting_id === zoomMeetingId) {
      confirmed = saved;
    } else if (!readError && (!saved || ["failed", "expired", "cancelled"].includes(saved.status))) {
      if (zoomMeetingId) await cancelZoomMeeting(zoomMeetingId).catch(error => logCleanupFailure(supabase, {
        bookingId, prospectId: booking.prospect_id, name, email, error, resourceId: zoomMeetingId,
        operation: "cancel_zoom_after_confirm_write_failure",
      }));
      await deleteCalendarEvent(calendarId, googleEventId).catch(error => logCleanupFailure(supabase, {
        bookingId, prospectId: booking.prospect_id, name, email, error, resourceId: googleEventId,
        operation: "delete_calendar_event_after_confirm_write_failure",
      }));
      return fail(503, "booking_service_unavailable");
    } else {
      await recordBookingIssue(supabase, { bookingId, prospectId: booking.prospect_id, operation: "verify_confirmation", source: "native_booking_cleanup_failure", title: `Booking confirmation needs review: ${name}`, description: `Cannot verify booking ${bookingId} for ${email}. Preserve Zoom ${zoomMeetingId || "not used"} and Calendar ${calendarId}/${googleEventId} until its saved status is checked. Do not create a second booking.` });
      return fail(503, "booking_confirmation_pending");
    }
  }

  const emailResult = await sendConfirmationEmail(supabase, {
    booking: { ...booking, name, email }, bookingType, joinUrl: zoomJoinUrl, manageToken,
  }).catch(() => ({ sent: false }));
  if (!emailResult.sent) await recordBookingIssue(supabase, { bookingId, prospectId: booking.prospect_id, operation: "send_confirmation_email", source: "native_booking_email_failure", title: `Booking confirmed; email needs attention: ${name}`, description: `Booking ${bookingId} is confirmed, but its email to ${email} was not confirmed sent. Check provider history before resending. Keep the existing booking and meeting.` });

  return NextResponse.json({
    success: true,
    bookingId: confirmed.id,
    startsAt: confirmed.starts_at,
    endsAt: confirmed.ends_at,
    visitorTimezone: confirmed.visitor_timezone,
    joinUrl: confirmed.zoom_join_url,
    confirmationEmailSent: emailResult.sent,
    manageUrl: new URL(`/book/manage/${manageToken}`, siteOrigin()).toString(),
  });
}
