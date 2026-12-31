// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import ProspectDetail from "./page";

const state = vi.hoisted(() => ({ db: null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb: async () => ({ db: state.db }) }));
vi.mock("@/lib/server/office/deal-events", () => ({ cancelHostedEvent: vi.fn(), markEventNoShow: vi.fn() }));
vi.mock("./ask-eddie-actions", () => ({ default: () => null }));
vi.mock("../../../office-ui", () => ({ Card: ({ title, children }) => <section><h3>{title}</h3>{children}</section>, formatDate: value => value, formatMoney: value => String(value), inputClass: "input", buttonClass: "button" }));

const company = { id: "saved-company", name: "CloudFit Software", domain: "cloudfitsoftware.com", industry: "information technology & services", employee_count: 280 };
function database({ companyData = company, companyError = null, companyId = "saved-company" } = {}) {
  state.db = createSupabaseAdminMock({ tables: {
    eddy_review_directory: { data: { id: "saved-contact", full_name: "Ashley Kelly", email: "qa@example.invalid", status: "qualified", score: 60, company_id: companyId }, error: null },
    // Match the installed schema, so selecting a nonexistent column fails as it does live.
    companies: ({ calls }) => {
      const fields = String(calls.find(call => call.method === "select")?.args[0] || "").split(",");
      if (fields.some(field => !Object.hasOwn(company, field))) return { data: null, error: { code: "42703", message: "Private database column error" } };
      return { data: companyData, error: companyError };
    },
    tasks: { data: [{ id: "review-task", title: "Review individually enriched research contact", description: "No outreach is approved.", status: "open", priority: "normal", created_at: "2026-12-11T14:19:03Z" }], error: null },
  } });
}
const render = async () => renderToStaticMarkup(await ProspectDetail({ params: Promise.resolve({ id: "saved-contact" }) }));
const companyCard = html => html.split("<h3>Company</h3>")[1].split("</section>")[0];
beforeEach(() => database());

it("shows the saved company and employee count alongside the existing score and review task", async () => {
  const html = await render();
  expect(companyCard(html)).toContain("CloudFit Software");
  expect(companyCard(html)).toContain("cloudfitsoftware.com");
  expect(companyCard(html)).toContain("280 employees");
  expect(html).toContain("score 60");
  expect(html).toContain("Review individually enriched research contact");
});

it("reports a failed company load without exposing private errors or hiding the contact and task", async () => {
  database({ companyData: null, companyError: { message: "Private backend failure" } });
  const html = await render();
  expect(companyCard(html)).toContain('role="alert"');
  expect(companyCard(html)).toContain("Company details could not be loaded");
  expect(html).not.toContain("Private backend failure");
  expect(html).toContain("Ashley Kelly");
  expect(html).toContain("Review individually enriched research contact");
});

it("explains when no company is linked", async () => {
  database({ companyId: null });
  expect(companyCard(await render())).toContain("No company is linked to this contact");
});

it("distinguishes an unavailable company record from a failed query", async () => {
  database({ companyData: null });
  const html = companyCard(await render());
  expect(html).toContain("No company details are available for this contact");
  expect(html).not.toContain('role="alert"');
});

it.each([null, 0])("does not invent an employee count when the stored value is %s", async employee_count => {
  database({ companyData: { ...company, employee_count } });
  const html = companyCard(await render());
  expect(html).toContain("CloudFit Software");
  expect(html).toMatch(/<dt[^>]*>Size<\/dt><dd>—<\/dd>/);
  expect(html).not.toContain("0 employees");
});

it("does not fall back to an unscoped contact for an archived or unknown ID",async()=>{
  state.db=createSupabaseAdminMock({tables:{prospects:{data:{id:"saved-contact",status:"previous_inquiry"},error:null}}});
  await expect(render()).rejects.toThrow(/404|NOT_FOUND/);
  expect(state.db.from.mock.calls.map(([name])=>name)).toEqual(["eddy_sales_prospects","eddy_review_directory"]);
});
it("does not fall back to research when sales classification fails",async()=>{
  state.db=createSupabaseAdminMock({tables:{eddy_sales_prospects:{data:null,error:{message:"internal"}}}});
  expect(await render()).toContain("Contact details are unavailable");
  expect(state.db.from).toHaveBeenCalledTimes(1);
});

it.each([[110.30,30.20,80.10],[50,75,0],[null,5,0],[125,125,0]])(
  "shows the timeline without a generated revenue column for expected %s and refunded %s", async (expected, refunded, net) => {
    state.db = createSupabaseAdminMock({ tables: {
      eddy_sales_prospects: {data:{id:"saved-contact",full_name:"Sales example",status:"new",score:0},error:null},
      eddy_sales_deals: ({calls}) => {
        const fields = calls.find(call => call.method === "select").args[0].split(",");
        if (fields.includes("net_revenue")) return {data:null,error:{code:"42703"}};
        return {data:[{id:"deal",title:"Test timeline",stage:"cancelled",outcome:"lost",
          expected_value:expected,amount_refunded:refunded,refund_status:"partial",currency:"usd",updated_at:"2026-12-30T00:00:00Z"}],error:null};
      }
    }});
    const html = await render();
    expect(html).toContain("Test timeline");
    expect(html).toContain("net revenue " + net);
  }
);
