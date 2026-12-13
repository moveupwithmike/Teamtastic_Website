import React, { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import CorporateLeadForm from "./CorporateLeadForm";
const captureLead = vi.fn(async (..._args) => ({ success: true }));
vi.mock("@/lib/lead-client", () => ({ captureLead: (...args) => captureLead(...args), createSubmissionId: () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/CheckoutButton", () => ({ default: ({ children }) => <button>{children}</button> }));
vi.mock("@/components/TurnstileWidget", () => ({ default: function TestVerification({ onToken }) { useEffect(() => onToken("test-token"), [onToken]); return null; } }));
let root, container;
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); captureLead.mockClear(); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
it("submits the native date control even if React has not received its change event", async () => {
  await act(async () => root.render(<CorporateLeadForm holidayQualification />));
  const input = container.querySelector('input[name="preferredEventDate"]');
  // Model a native picker/autofill update before the React change callback.
  input.value = "2026-12-17";
  container.querySelector('input[name="alternateEventDate"]').value = "2026-12-18";
  container.querySelector('select[name="timeZone"]').value = "America/New_York";
  container.querySelector('select[name="hostLanguage"]').value = "es";
  await act(async () => container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(captureLead).toHaveBeenCalledWith(expect.objectContaining({
    preferredEventDate: "2026-12-17", alternateEventDate: "2026-12-18", timeZone: "America/New_York", hostLanguage: "es",
    context: expect.objectContaining({ preferredEventDate: "2026-12-17", alternateEventDate: "2026-12-18" }),
  }));
});

it("requests the fixed-price show with an exact headcount and offers follow-up after submission", async () => {
  await act(async () => root.render(
    <CorporateLeadForm starterGameShow defaultOccasion="social-hour" successBody="Michael will follow up with booking details." />
  ));
  const headcount = container.querySelector('input[name="teamSize"]');
  expect(headcount.max).toBe("15");
  expect(container.textContent).toContain("$249 per group");
  headcount.value = "15";
  container.querySelector('input[name="preferredEventDate"]').value = "2026-12-17";
  await act(async () => container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(captureLead).toHaveBeenCalledWith(expect.objectContaining({
    packageInterest: "starter-game-show",
    teamSize: "15",
    preferredEventDate: "2026-12-17",
    context: expect.objectContaining({ packageInterest: "starter-game-show" }),
  }));
  expect(container.textContent).toContain("Michael will follow up with booking details.");
  expect(container.textContent).not.toContain("$200 deposit");
});
