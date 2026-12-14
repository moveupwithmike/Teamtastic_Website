import { afterEach, expect, it, vi } from "vitest";
import { bookingPath, clearBookingPrefill, readBookingPrefill, saveBookingPrefill, stripLegacyBookingContact } from "./booking-prefill";

const submissionId = "11111111-1111-4111-8111-111111111111";
const otherSubmissionId = "22222222-2222-4222-8222-222222222222";
const contact = { name: "Morgan Lee", email: "morgan@example.com", company: "Example Events" };
const emptyContact = { name: "", email: "", company: "" };

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

it("prefills a booking only when the link matches the stored inquiry", () => {
  saveBookingPrefill(submissionId, contact);
  window.history.replaceState(null, "", bookingPath(submissionId));
  expect(window.location.search).toBe(`?submission_id=${submissionId}`);
  expect(readBookingPrefill()).toEqual({ ...contact, submissionId });
  expect(readBookingPrefill()).toEqual({ ...contact, submissionId });

  window.history.replaceState(null, "", bookingPath(otherSubmissionId));
  expect(readBookingPrefill()).toEqual({ ...emptyContact, submissionId: otherSubmissionId });
  window.history.replaceState(null, "", bookingPath(null));
  expect(readBookingPrefill()).toEqual({ ...emptyContact, submissionId: "" });
});

it("clears the contact details for a confirmed booking while preserving the inquiry reference", () => {
  saveBookingPrefill(submissionId, contact);
  window.history.replaceState(null, "", bookingPath(submissionId));
  clearBookingPrefill(otherSubmissionId);
  expect(readBookingPrefill()).toEqual({ ...contact, submissionId });
  clearBookingPrefill(submissionId);
  expect(readBookingPrefill()).toEqual({ ...emptyContact, submissionId });
});

it("strips contact details from older links before the scheduler reads them", () => {
  const query = new URLSearchParams({ ...contact, utm_source: "email" });
  window.history.replaceState({ existing: true }, "", `/book?${query}#times`);
  stripLegacyBookingContact();
  expect(window.location.search).toBe("?utm_source=email");
  expect(window.location.hash).toBe("#times");
  expect(window.history.state).toEqual({ existing: true });
  expect(readBookingPrefill()).toEqual({ ...contact, submissionId: "" });
  expect(readBookingPrefill()).toEqual({ ...emptyContact, submissionId: "" });
});

it("keeps the inquiry reference available when browser storage is blocked", () => {
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => { throw new Error("Storage is blocked"); });
  window.history.replaceState(null, "", bookingPath(submissionId));
  saveBookingPrefill(submissionId, contact);
  expect(readBookingPrefill()).toEqual({ ...emptyContact, submissionId });
});
