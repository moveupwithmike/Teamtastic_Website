const BOOKING_PREFILL_KEY = "teamtastic_booking_prefill";
const LEGACY_PREFILL = Symbol.for("teamtastic.legacyBookingPrefill");
const CONTACT_LIMITS = { name: 120, email: 254, company: 160 };
const SUBMISSION_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** @typedef {{ name: string, email: string, company: string, submissionId: string }} BookingPrefill */
/** @typedef {Window & { [LEGACY_PREFILL]?: BookingPrefill }} BookingWindow */

function cleanContact(value) {
  return {
    name: typeof value?.name === "string" ? value.name.slice(0, CONTACT_LIMITS.name) : "",
    email: typeof value?.email === "string" ? value.email.slice(0, CONTACT_LIMITS.email) : "",
    company: typeof value?.company === "string" ? value.company.slice(0, CONTACT_LIMITS.company) : "",
  };
}

export function bookingPath(submissionId) {
  return SUBMISSION_ID.test(submissionId) ? `/book?submission_id=${submissionId}` : "/book";
}

export function saveBookingPrefill(submissionId, contact) {
  if (!SUBMISSION_ID.test(submissionId)) return;
  try {
    window.sessionStorage.setItem(BOOKING_PREFILL_KEY, JSON.stringify({ ...cleanContact(contact), submissionId }));
  } catch {
    // The scheduler remains usable when browser storage is unavailable.
  }
}

// Older links still prefill, but remove their contact fields before analytics
// initialize. Keep those details in this document only.
export function stripLegacyBookingContact() {
  const browser = /** @type {BookingWindow} */ (window);
  if (browser.location.pathname !== "/book") return;
  const url = new URL(browser.location.href);
  const contactFields = Object.keys(CONTACT_LIMITS);
  if (!contactFields.some((key) => url.searchParams.has(key))) return;

  const submissionId = url.searchParams.get("submission_id") || "";
  browser[LEGACY_PREFILL] = {
    ...cleanContact(Object.fromEntries(contactFields.map((key) => [key, url.searchParams.get(key)]))),
    submissionId: SUBMISSION_ID.test(submissionId) ? submissionId : "",
  };
  contactFields.forEach((key) => url.searchParams.delete(key));
  try { browser.history.replaceState(browser.history.state, "", url); }
  catch { /* The legacy link can still open the scheduler if history is restricted. */ }
}

export function readBookingPrefill() {
  stripLegacyBookingContact();
  const browser = /** @type {BookingWindow} */ (window);
  const queryId = new URLSearchParams(browser.location.search).get("submission_id") || "";
  const submissionId = SUBMISSION_ID.test(queryId) ? queryId : "";
  const legacy = browser[LEGACY_PREFILL];
  delete browser[LEGACY_PREFILL];
  if (legacy?.submissionId === submissionId) return legacy;

  let stored;
  if (submissionId) {
    try { stored = JSON.parse(browser.sessionStorage.getItem(BOOKING_PREFILL_KEY) || "null"); }
    catch { /* An invalid or unavailable session value is treated as empty. */ }
  }
  return { ...cleanContact(stored?.submissionId === submissionId ? stored : null), submissionId };
}

export function clearBookingPrefill(submissionId) {
  if (!SUBMISSION_ID.test(submissionId)) return;
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(BOOKING_PREFILL_KEY) || "null");
    if (stored?.submissionId === submissionId) window.sessionStorage.removeItem(BOOKING_PREFILL_KEY);
  } catch {
    // Booking confirmation can succeed without browser storage.
  }
}
