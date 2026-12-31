// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { classifyHosted, hostedOwner, loadHostedReview } from "@/lib/server/office/hosted-review";
import Page from "./page";

const {requireOfficeUser, getSupabaseAdmin} = vi.hoisted(() => ({
  requireOfficeUser:vi.fn(), getSupabaseAdmin:vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw Error("Private"); } }));
vi.mock("@/lib/server/office-auth", () => ({ requireOfficeUser }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin }));

const fixture = (id, other = {}) => ({
  source_row: id, role_signal: "contact", related_date: null, company_group: 1, company_label: "Sample", contact_name: "Person " + id,
  event_partner: "Provider", record_date: "2025-06-01", source_status: "Verify details",
  review_status: "pending", evidence_match: "email", work_email: "never@example.test", ...other,
});
function database(data, error = null) {
  const limit = vi.fn().mockResolvedValue({data, error});
  const select = vi.fn().mockReturnValue({ order: () => ({limit}) });
  return {from: vi.fn().mockReturnValue({select}), select};
}
const batch = Array.from({length:387}, (_,i) => fixture(i + 8));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("Previously hosted review", () => {
  it("requires a single explicit owner regardless of Office login settings", () => {
    const user = {email:"staff@example.test"};
    vi.stubEnv("OFFICE_ALLOWED_EMAIL",user.email);
    for (const value of ["", "staff@example.test,foo@example.test", "staff"]) {
      vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL",value);
      expect(hostedOwner(user)).toBe(false);
    }
  });
  it("blocks other office users before accessing any data", async () => {
    vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL","owner@example.test");
    vi.mocked(requireOfficeUser).mockResolvedValue({email:"staff@example.test"});
    await expect(Page()).rejects.toThrow("Private");
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });
  it("loads just the reviewed projection, without addresses or messaging controls", async () => {
    const db = database(batch);
    vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL","owner@example.test");
    vi.mocked(requireOfficeUser).mockResolvedValue({email:"Owner@example.test"});
    vi.mocked(getSupabaseAdmin).mockReturnValue(db);
    const html = renderToStaticMarkup(await Page());
    expect(db.from).toHaveBeenCalledExactlyOnceWith("eddy_previously_hosted");
    expect(db.select.mock.calls[0][0]).not.toContain("work_email");
    expect(html).toContain("Outreach disabled");
    expect(html).not.toMatch(/mailto:|<form|never@example|send email|approve outreach/i);
    expect(batch).toHaveLength(387);
  });
  it("rejects partial, duplicate, excluded, wrong or failed batches", async () => {
    for (const data of [[],batch.slice(1),[batch[1],...batch.slice(1)],
      [fixture(8,{record_date:"2026-01-18"}),...batch.slice(1)],[fixture(8,{role_signal:null}),...batch.slice(1)],
      [fixture(8,{role_signal:"unknown"}),...batch.slice(1)]]) {
      expect(await loadHostedReview(database(data))).toBeNull();
    }
    expect(await loadHostedReview(database(batch,{message:"internal failure"}))).toBeNull();
  });
  it("requires person-specific evidence and preserves restrictions", () => {
    const classify = (role_signal, other = {}) => classifyHosted(fixture(8,{role_signal,...other}));
    expect(classify("booking",{related_date:"2024-06-01"})).toMatchObject({tier:1,relatedDate:"2024-06-01"});
    expect(classify("repeat",{related_date:"2024-06-01"}).tier).toBe(2);
    expect(classify("repeat",{related_date:"2025-06-01"}).tier).toBe(4);
    expect(classify("repeat").tier).toBe(4);
    for (const role of ["contact","organizer","payment","invoice","prizes","link","setup"]) {
      expect(classify(role).tier).toBe(3);
    }
    for (const role of ["feedback","feedbackRequest","reminder","reply","research"]) {
      expect(classify(role).tier).toBe(4);
    }
    for (const override of [{review_status:"hold"},{source_status:"On hold"},{review_status:"exclude"},
      {contact_name:null},{company_label:""},{evidence_match:"name"},{evidence_match:"unavailable"}]) {
      expect(classify("booking",override).tier).toBe(4);
    }
    expect(classify("booking",{source_status:"On hold"}).held).toBe(true);
  });
});
