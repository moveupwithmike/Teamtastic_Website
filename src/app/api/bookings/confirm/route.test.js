// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";

const getSupabaseAdmin = vi.fn();
vi.mock("@/lib/server/supabase-admin", () => ({
  getSupabaseAdmin: () => getSupabaseAdmin(),
}));

const createZoomMeeting = vi.fn((..._args) => undefined);
const cancelZoomMeeting = vi.fn((..._args) => Promise.resolve());
vi.mock("@/lib/server/zoom", () => ({
  createZoomMeeting: (...args) => createZoomMeeting(...args),
  cancelZoomMeeting: (...args) => cancelZoomMeeting(...args),
}));

const getCalendarBusyRanges = vi.fn((..._args) => Promise.resolve([]));
const createCalendarEvent = vi.fn((..._args) => undefined);
const deleteCalendarEvent = vi.fn((..._args) => Promise.resolve());
vi.mock("@/lib/server/google-calendar", () => ({
  getCalendarBusyRanges: (...args) => getCalendarBusyRanges(...args),
  createCalendarEvent: (...args) => createCalendarEvent(...args),
  deleteCalendarEvent: (...args) => deleteCalendarEvent(...args),
}));

const sendViaResend = vi.fn();
vi.mock("@/lib/server/email", () => ({ sendViaResend: (...args) => sendViaResend(...args) }));

const BOOKING_ROW = {
  id: "booking_1",
  name: "Jordan Rivera",
  email: "jordan@example.com",
  visitor_timezone: "America/New_York",
  starts_at: "2026-09-01T15:00:00.000Z",
  ends_at: "2026-09-01T15:15:00.000Z",
  prospect_id: "prospect_1",
};
const BOOKING_TYPE_ROW = { name: "Intro Call", zoom_enabled: true, duration_minutes: 15 };
const SETTINGS_ROW = { owner_timezone: "America/Chicago", google_calendar_id: "cal_primary" };

function validBody(overrides = {}) {
  return {
    bookingTypeSlug: "intro-call-15",
    name: "Jordan Rivera",
    email: "jordan@example.com",
    company: "Acme",
    visitorTimezone: "America/New_York",
    startsAt: "2026-09-01T15:00:00.000Z",
    turnstileToken: "development-bypass",
    ...overrides,
  };
}

async function postConfirm(body, headers = {}) {
  const { POST } = await import("./route.js");
  const request = new Request("https://teamtastic.com/api/bookings/confirm", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", ...headers },
    body: JSON.stringify(body),
  });
  return POST(request);
}

function baseSupabaseTables({
  bookingType = BOOKING_TYPE_ROW,
  confirmUpdateError = null,
  confirmedBooking = { ...BOOKING_ROW, zoom_join_url: "https://zoom.us/j/123" },
  readbackBooking = { ...BOOKING_ROW, status: "failed", google_event_id: null, zoom_meeting_id: null, zoom_join_url: null },
  readbackError = null,
} = {}) {
  return {
    bookings: ({ calls }) => {
      if (calls.some((c) => c.method === "update")) return { data: confirmUpdateError ? null : confirmedBooking, error: confirmUpdateError };
      if (calls.some(c => c.method === "select" && c.args[0].includes("status"))) return { data: readbackBooking, error: readbackError };
      return { data: BOOKING_ROW, error: null };
    },
    booking_types: () => ({ data: bookingType, error: null }),
    booking_settings: () => ({ data: SETTINGS_ROW, error: null }),
    tasks: () => ({ data: null, error: null }),
    messages: () => ({ data: null, error: null }),
  };
}

describe("booking confirm", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
    delete process.env.TURNSTILE_SECRET_KEY; // enables the development-bypass path
    delete process.env.RESEND_API_KEY; // sendConfirmationEmail is fire-and-forget; keep it inert by default
    getSupabaseAdmin.mockReset();
    getCalendarBusyRanges.mockReset().mockResolvedValue([]);
    sendViaResend.mockReset().mockResolvedValue({ reserved: true, sent: true, providerMessageId: "email_1" });
    cancelZoomMeeting.mockReset().mockResolvedValue(undefined);
    deleteCalendarEvent.mockReset().mockResolvedValue(undefined);
    createZoomMeeting.mockReset();
    cancelZoomMeeting.mockClear();
    createCalendarEvent.mockReset();
    deleteCalendarEvent.mockClear();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("rejects an invalid request (missing name)", async () => {
    const response = await postConfirm(validBody({ name: "" }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.reason).toBe("invalid_request");
  });

  it("rejects when bot verification fails", async () => {
    const response = await postConfirm(validBody({ turnstileToken: "not-the-bypass-token" }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.reason).toBe("bot_verification_failed");
  });

  it("returns 503 when hold_booking_slot itself errors", async () => {
    const supabase = createSupabaseAdminMock({
      tables: baseSupabaseTables(),
      rpc: { hold_booking_slot: () => ({ data: null, error: { code: "hold_failed" } }) },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postConfirm(validBody({ email: "hold-error@example.com" }));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.reason).toBe("booking_service_unavailable");
  });

  it("maps a rejected hold (slot already taken) to 409 without touching Zoom or Calendar", async () => {
    const supabase = createSupabaseAdminMock({
      tables: baseSupabaseTables(),
      rpc: { hold_booking_slot: () => ({ data: { held: false, reason: "slot_unavailable" }, error: null }) },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postConfirm(validBody({ email: "taken-slot@example.com" }));
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.reason).toBe("slot_unavailable");
    expect(createZoomMeeting).not.toHaveBeenCalled();
    expect(createCalendarEvent).not.toHaveBeenCalled();
  });

  it("holds the slot, provisions Zoom + Calendar, and confirms the booking end to end", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockResolvedValue({ eventId: "gcal_1" });

    const supabase = createSupabaseAdminMock({
      tables: baseSupabaseTables(),
      rpc: { hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }) },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postConfirm(validBody({ email: "happy-path@example.com" }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.bookingId).toBe("booking_1");
    expect(body.joinUrl).toBe("https://zoom.us/j/123");
    expect(createZoomMeeting).toHaveBeenCalledWith(
      expect.objectContaining({ topic: expect.stringContaining("Jordan Rivera") }),
    );
    expect(createCalendarEvent).toHaveBeenCalledWith(
      expect.objectContaining({ calendarId: "cal_primary", attendeeEmail: "happy-path@example.com" }),
    );
  });

  it("rolls back the provider resources if the held booking disappeared before confirmation", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockResolvedValue({ eventId: "gcal_1" });
    const supabase = createSupabaseAdminMock({
      tables: baseSupabaseTables({ confirmedBooking: null }),
      rpc: { hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }) },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postConfirm(validBody({ email: "hold-disappeared@example.com" }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ success: false, reason: "booking_service_unavailable" });
    expect(cancelZoomMeeting).toHaveBeenCalledWith("zoom_1");
    expect(deleteCalendarEvent).toHaveBeenCalledWith("cal_primary", "gcal_1");
    expect(supabase.rpc).toHaveBeenCalledWith("fail_booking_hold", {
      p_booking_id: "booking_1", p_error: "confirm_write_failed",
    });
  });

  it("rolls back with an urgent task and 502 when Zoom provisioning fails", async () => {
    createZoomMeeting.mockRejectedValue(new Error("zoom outage"));

    const supabase = createSupabaseAdminMock({
      tables: baseSupabaseTables(),
      rpc: {
        hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }),
        fail_booking_hold: () => ({ data: null, error: null }),
      },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postConfirm(validBody({ email: "zoom-fail@example.com" }));
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body.reason).toBe("zoom_meeting_failed");
    expect(createCalendarEvent).not.toHaveBeenCalled();
    expect(supabase.rpc).toHaveBeenCalledWith(
      "fail_booking_hold",
      expect.objectContaining({ p_booking_id: "booking_1" }),
    );
  });

  it("cancels the just-created Zoom meeting and rolls back when Calendar provisioning fails", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockRejectedValue(new Error("calendar outage"));

    const supabase = createSupabaseAdminMock({
      tables: baseSupabaseTables(),
      rpc: {
        hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }),
        fail_booking_hold: () => ({ data: null, error: null }),
      },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postConfirm(validBody({ email: "calendar-fail@example.com" }));
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body.reason).toBe("calendar_event_failed");
    expect(cancelZoomMeeting).toHaveBeenCalledWith("zoom_1");
  });

  it("still records an urgent task when the Zoom rollback itself fails after a Calendar failure", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockRejectedValue(new Error("calendar outage"));
    cancelZoomMeeting.mockRejectedValue(new Error("zoom cancel also failed"));

    const taskInserts = [];
    const supabase = createSupabaseAdminMock({
      tables: {
        ...baseSupabaseTables(),
        tasks: ({ calls }) => {
          const insertCall = calls.find((c) => c.method === "insert" || c.method === "upsert");
          if (insertCall) taskInserts.push(insertCall.args[0]);
          return { data: null, error: null };
        },
      },
      rpc: {
        hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }),
        fail_booking_hold: () => ({ data: null, error: null }),
      },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postConfirm(validBody({ email: "calendar-and-cleanup-fail@example.com" }));
    const body = await response.json();

    // The primary-failure response is unaffected by the rollback also failing.
    expect(response.status).toBe(502);
    expect(body.reason).toBe("calendar_event_failed");
    expect(cancelZoomMeeting).toHaveBeenCalledWith("zoom_1");

    // But the failed rollback is no longer silently swallowed: it produces its
    // own urgent task in addition to the primary-failure task.
    expect(taskInserts).toHaveLength(2);
    expect(taskInserts.some((task) => task.source === "native_booking_cleanup_failure")).toBe(true);
  });

  it("rolls back Zoom and Calendar when the final confirm write fails", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockResolvedValue({ eventId: "gcal_1" });

    const supabase = createSupabaseAdminMock({
      tables: baseSupabaseTables({ confirmUpdateError: { code: "write_conflict" } }),
      rpc: {
        hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }),
        fail_booking_hold: () => ({ data: null, error: null }),
      },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postConfirm(validBody({ email: "confirm-write-fail@example.com" }));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.reason).toBe("booking_service_unavailable");
    expect(cancelZoomMeeting).toHaveBeenCalledWith("zoom_1");
    expect(deleteCalendarEvent).toHaveBeenCalledWith("cal_primary", "gcal_1");
  });
  it("continues Calendar cleanup when Zoom cleanup and its alert both fail", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockResolvedValue({ eventId: "gcal_1" });
    cancelZoomMeeting.mockRejectedValue(new Error("Zoom cancel failed"));
    const supabase = createSupabaseAdminMock({ tables: { ...baseSupabaseTables({ confirmUpdateError: { code: "write_failed" } }), tasks: () => { throw new Error("Task storage unavailable"); } }, rpc: { hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }) } });
    getSupabaseAdmin.mockReturnValue(supabase);
    const response = await postConfirm(validBody({ email: "cleanup-alert-failed@example.com" }));
    expect(response.status).toBe(503);
    expect(deleteCalendarEvent).toHaveBeenCalledWith("cal_primary", "gcal_1");
  });

  it("retains a confirmed booking and alerts the owner when confirmation email is refused", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockResolvedValue({ eventId: "gcal_1" });
    sendViaResend.mockResolvedValue({ reserved: false, sent: false, reason: "send_unavailable" });
    const tasks = [];
    const supabase = createSupabaseAdminMock({ tables: { ...baseSupabaseTables(), tasks: ({ calls }) => { tasks.push(calls.find(c => c.method === "insert" || c.method === "upsert")?.args[0]); return { error: null }; } }, rpc: { hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }) } });
    getSupabaseAdmin.mockReturnValue(supabase);
    const response = await postConfirm(validBody({ email: "email-refused@example.com" }));
    const body = await response.json();
    expect(response.status).toBe(200);expect(body.confirmationEmailSent).toBe(false);
    expect(body.manageUrl).toMatch(/\/book\/manage\//);
    expect(tasks.some(t => t?.source === "native_booking_email_failure")).toBe(true);
    expect(cancelZoomMeeting).not.toHaveBeenCalled();expect(deleteCalendarEvent).not.toHaveBeenCalled();
  });

  it("recovers an acknowledged-late confirmation without deleting its working meeting", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockResolvedValue({ eventId: "gcal_1" });
    const supabase = createSupabaseAdminMock({ tables: baseSupabaseTables({ confirmUpdateError: { message: "response lost" }, readbackBooking: { ...BOOKING_ROW, status: "confirmed", google_event_id: "gcal_1", zoom_meeting_id: "zoom_1", zoom_join_url: "https://zoom.us/j/123" } }), rpc: { hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }) } });
    getSupabaseAdmin.mockReturnValue(supabase);
    const response = await postConfirm(validBody({ email: "acknowledgement-lost@example.com" }));
    expect(response.status).toBe(200);expect((await response.json()).success).toBe(true);
    expect(cancelZoomMeeting).not.toHaveBeenCalled();expect(deleteCalendarEvent).not.toHaveBeenCalled();
  });

  it("preserves provider resources for review when neither confirmation nor rollback can be verified", async () => {
    createZoomMeeting.mockResolvedValue({ meetingId: "zoom_1", joinUrl: "https://zoom.us/j/123" });
    createCalendarEvent.mockResolvedValue({ eventId: "gcal_1" });
    const tasks = [];
    const supabase = createSupabaseAdminMock({ tables: { ...baseSupabaseTables({ confirmUpdateError: { message: "timeout" }, readbackError: { message: "offline" } }), tasks: ({ calls }) => { tasks.push(calls.find(c => c.method === "insert" || c.method === "upsert")?.args[0]); return { error: null }; } }, rpc: { hold_booking_slot: () => ({ data: { held: true, booking_id: "booking_1" }, error: null }), fail_booking_hold: () => ({ error: { message: "offline" } }) } });
    getSupabaseAdmin.mockReturnValue(supabase);
    const response = await postConfirm(validBody({ email: "confirmation-unknown@example.com" }));
    expect((await response.json()).reason).toBe("booking_confirmation_pending");
    expect(cancelZoomMeeting).not.toHaveBeenCalled();expect(deleteCalendarEvent).not.toHaveBeenCalled();
    expect(tasks.some(t => t?.description?.includes("zoom_1") && t?.description?.includes("gcal_1"))).toBe(true);
  });

  it("rechecks Calendar after holding the slot and stops a newly busy time", async () => {
    getCalendarBusyRanges.mockResolvedValue([{ start: new Date(BOOKING_ROW.starts_at), end: new Date(BOOKING_ROW.ends_at) }]);
    const supabase=createSupabaseAdminMock({tables:baseSupabaseTables(),rpc:{hold_booking_slot:()=>({data:{held:true,booking_id:'booking_1'},error:null})}});getSupabaseAdmin.mockReturnValue(supabase);
    const response=await postConfirm(validBody({email:'new-calendar-conflict@example.com'}));
    expect(response.status).toBe(409);expect((await response.json()).reason).toBe('slot_unavailable');
    expect(createZoomMeeting).not.toHaveBeenCalled();expect(createCalendarEvent).not.toHaveBeenCalled();
    expect(supabase.rpc).toHaveBeenCalledWith('fail_booking_hold',expect.objectContaining({p_booking_id:'booking_1'}));
  });
  it("fails closed and releases the hold if the final Calendar check fails", async () => {
    getCalendarBusyRanges.mockRejectedValue(new Error('Calendar unavailable'));
    const supabase=createSupabaseAdminMock({tables:baseSupabaseTables(),rpc:{hold_booking_slot:()=>({data:{held:true,booking_id:'booking_1'},error:null})}});getSupabaseAdmin.mockReturnValue(supabase);
    const response=await postConfirm(validBody({email:'calendar-recheck-failed@example.com'}));
    expect(response.status).toBe(503);expect((await response.json()).reason).toBe('availability_unavailable');
    expect(createZoomMeeting).not.toHaveBeenCalled();expect(createCalendarEvent).not.toHaveBeenCalled();
  });

});
