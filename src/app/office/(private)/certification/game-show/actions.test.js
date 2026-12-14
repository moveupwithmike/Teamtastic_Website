// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sendGameShowTestConfirmation } from "./actions";

const getOfficeUser = vi.fn();
const getSupabaseAdmin = vi.fn();
vi.mock("@/lib/server/office-auth", () => ({ getOfficeUser: () => getOfficeUser() }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => getSupabaseAdmin() }));

const request = {
  submissionId: "11111111-1111-4111-8111-111111111111",
  name: "Test & <Organizer>",
  preferredEventDate: "2026-12-17",
  teamSize: "12",
};
const staff = { id: "office-test-staff", email: "Staff@example.com" };
const rpc = vi.fn();
const send = vi.fn();

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("RESEND_FROM_EMAIL", "hello@example.com");
  vi.stubGlobal("fetch", send);
  getOfficeUser.mockResolvedValue(staff);
  getSupabaseAdmin.mockReturnValue({ rpc });
  rpc.mockResolvedValue({ data: { allowed: true }, error: null });
  send.mockImplementation(async () => Response.json({ id: "test-email" }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("requires an authenticated Office user before calling the database or email provider", async () => {
  getOfficeUser.mockResolvedValue(null);
  expect(await sendGameShowTestConfirmation(request)).toMatchObject({ success: false, message: expect.stringContaining("Sign in") });
  expect(getSupabaseAdmin).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it.each([
  { preferredEventDate: "2026-02-31" }, { teamSize: "16" }, { teamSize: "1.5" }, { name: " " }, { submissionId: "invalid" },
])("rejects invalid form inputs before reserving an email: %j", async (invalid) => {
  expect(await sendGameShowTestConfirmation({ ...request, ...invalid })).toMatchObject({ success: false });
  expect(getSupabaseAdmin).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it("uses the normal confirmation email and send controls with only the signed-in recipient", async () => {
  expect(await sendGameShowTestConfirmation({ ...request, email: "outside@example.com" })).toEqual({ success: true });
  expect(rpc.mock.calls).toEqual([
    ["reserve_email_send", { p_message_type: "inbound_confirmation", p_recipient: "staff@example.com" }],
    ["record_email_send_result", { p_message_type: "inbound_confirmation", p_sent: true }],
  ]);
  const [, options] = send.mock.calls[0];
  const message = JSON.parse(options.body);
  expect(message).toMatchObject({
    to: "staff@example.com",
    from: "hello@example.com",
    subject: "We received your Teamtastic Game Show date request",
  });
  expect(message.html).toContain("Test &amp; &lt;Organizer&gt;");
  expect(message.html).toContain("<strong>Requested date</strong></dt><dd>December 17, 2026</dd>");
  expect(message.html).toContain("<strong>Number of players</strong></dt><dd>12</dd>");
  expect(message.text).toContain("Thanks, Test & <Organizer>!\n\nRequested date: December 17, 2026\nNumber of players: 12\n\n");

  await sendGameShowTestConfirmation(request);
  expect(send.mock.calls[1][1].headers["Idempotency-Key"]).toBe(options.headers["Idempotency-Key"]);
});

it("does not send when the inbound confirmation policy blocks delivery", async () => {
  rpc.mockResolvedValue({ data: { allowed: false, reason: "inbound_auto_reply_disabled" }, error: null });
  expect(await sendGameShowTestConfirmation(request)).toMatchObject({ success: false, message: expect.stringContaining("blocked") });
  expect(send).not.toHaveBeenCalled();
});
