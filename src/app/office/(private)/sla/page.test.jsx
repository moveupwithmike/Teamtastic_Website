// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import HolidaySlaPage from "./page";

const { getOfficeDb } = vi.hoisted(() => ({ getOfficeDb: vi.fn() }));
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb }));
vi.mock("../../actions", () => ({ refreshHolidaySlaEscalations: vi.fn(), resolveHolidayEscalation: vi.fn() }));

it("shows an escalated task once and keeps an old unanswered form out of the action list", async () => {
  const created_at = new Date(Date.now() - 3600000).toISOString();
  const db = createSupabaseAdminMock({ tables: {
    eddy_sales_leads: { data: [
      { id: "live", prospect_id: "one", company: "Active", created_at },
      { id: "past", prospect_id: "two", company: "Historical", created_at },
    ] },
    eddy_sales_tasks: ({ eqValue }) => ({ data: eqValue("source") === "holiday_sla" ? [] : [
      { id: "task", fingerprint: "holiday:speed-to-lead:live", title: "Urgent review", due_at: created_at },
    ] }),
    eddy_sales_messages: { data: [{ prospect_id: "one", status: "failed", sent_at: created_at }] },
  } });
  getOfficeDb.mockResolvedValue({ db });
  const page = renderToStaticMarkup(await HolidaySlaPage());
  expect(page.match(/Urgent review/g)).toHaveLength(1);
  expect(page).toContain("No additional scheduled tasks are due.");
  expect(page).toContain("No recorded response · no active response task");
  expect(page.match(/Waiting 60 min/g)).toHaveLength(1);
  expect(db.rpc).not.toHaveBeenCalled();
});
