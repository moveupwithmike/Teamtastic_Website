// Keep the exact pathname used by funnel/lead attribution; never guess a page
// or turn a campaign-wide amount into a cost repeated on every landing page.
export function campaignCostPage(value) {
  if (typeof value !== "string") return null;
  const page = value.trim();
  if (!page || page.length > 500 || !page.startsWith("/") || page.startsWith("//") || /[?#\\\s]/u.test(page)) return null;
  try {
    return new URL(page, "https://attribution.invalid").pathname === page ? page : null;
  } catch { return null; }
}
