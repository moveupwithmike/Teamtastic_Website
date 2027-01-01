// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { it, vi, expect } from "vitest";
import { loadRetention } from "@/lib/server/office/retention";
import { loadOpportunityCalendar } from "@/lib/server/office/opportunity-calendar";
import Page from "./page";
import OfficeNavigation from "../office-navigation";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404"); }, usePathname: () => "/office/retention" }));
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb: async () => ({ user: { id: "test" }, db: {} }) }));
vi.mock("@/lib/server/office/retention", () => ({ loadRetention: vi.fn() }));
vi.mock("@/lib/server/office/opportunity-calendar", () => ({ loadOpportunityCalendar: vi.fn() }));
const sample = { ready: true, archive: 7, lostDays: 90, asOf: "2027-01-01T12:00:00Z",
  totals: { customer: 0, lost: 0, waiting: 0, held: 2 }, cards: [],
  holds: [{ kind: "customer", decision: "legacy", total: 2 }] };
async function render(value) {
  vi.mocked(loadRetention).mockResolvedValueOnce(value);
  return renderToStaticMarkup(await Page());
}

it("hides the direct route and both navigation menus by default", async () => {
  await expect(render(null)).rejects.toThrow("404");
  expect(loadOpportunityCalendar).not.toHaveBeenCalled();
  expect(renderToStaticMarkup(<OfficeNavigation />)).not.toContain("/office/retention");
  expect(renderToStaticMarkup(<OfficeNavigation showRetention />).match(/href="\/office\/retention"/g)).toHaveLength(2);
});
it("shows the archive separately and keeps legacy cases out of review", async () => {
  const html = await render(sample);
  expect(html).toContain("No reviews due");
  expect(html).toContain("7 archived");
  expect(html).toContain("Older record");
  expect(html).toContain("No outreach");
  expect(html).not.toMatch(/<button|<form|mailto:|href="\/office\/respond/);
});
it("does not imply a zero count when the read fails", async () => {
  const html = await render({ ready: false });
  expect(loadOpportunityCalendar).not.toHaveBeenCalled();
  expect(html).toContain('role="alert"');
  expect(html).not.toMatch(/No reviews due|Previous Inquiries/);
  expect(await render({ ...sample, archive: null })).toContain("Archive count unavailable");
  expect(await render({ ...sample, archive: undefined })).not.toContain("Previous Inquiries");
});
it("renders escaped history and recommendations without outreach controls", async () => {
  const html = await render({ ...sample, totals: { ...sample.totals, customer: 1, lost: 1 },
    cards: ["customer", "lost"].map(kind => ({ kind, company: "<script>", person: "Sample", interest: "Trivia",
      happened: "2026-09-01T15:00:00Z", due: "2026-11-30T15:00:00Z" })) });
  expect(html).toContain("Payment and completion verified");
  expect(html).toContain("Respect prior declines");
  expect(html).toContain("Contact permission has not been established");
  expect(html).not.toMatch(/<script>|<button|<form|mailto:/);
});

it("passes the authenticated context and keeps the review visible on calendar failure", async () => {
  vi.mocked(loadOpportunityCalendar).mockResolvedValueOnce({ ready: false });
  const html = await render(sample);
  expect(loadOpportunityCalendar).toHaveBeenCalledExactlyOnceWith({ user: { id: "test" }, db: {} }, 7);
  expect(html).toContain("Opportunity Calendar");
  expect(html).toContain("Calendar unavailable");
  expect(html).toContain("Older record");
  expect(html).not.toContain("No verified customer");
});
