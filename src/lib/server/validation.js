// Shared request-input sanitizer, previously copy-pasted into 5 route files
// with one silent divergence (stripe/checkout coerced non-strings via
// String(value || ""); everywhere else discarded them). Standardized here on
// the stricter typeof-check variant used by 4 of the 5 original copies.
export function clean(value, max = 300) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function optionalIsoDate(value) {
  const date = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}
