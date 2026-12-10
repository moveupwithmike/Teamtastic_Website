// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
vi.mock("server-only", () => ({}));
const user = { email: "owner@example.invalid" };
const config = () => ({ master_enabled: true, manual_apollo_enrichment_enabled: true, manual_apollo_enrichment_credit_cost: 1, manual_apollo_enrichment_rate_verified_at: new Date(Date.now() - 1000).toISOString() });
const candidate = { id: "c1", first_name: "QA", job_title: "HR Director", company_name: "QA Company", status: "discovered", updated_at: "2026-12-10T12:00:00Z", discovery_query: { protected_search_id: "s1" } };
const input = { action_type: "prepare_apollo_contact_enrichment", target_id: "c1", max_credits: 1, business_purpose: "Owner-supervised test of work-contact capture; no outreach." };
function dbFor(settings = config(), tables = {}, rpc = {}) { return createSupabaseAdminMock({ tables: { system_config: { data: settings, error: null }, apollo_candidates: { data: candidate, error: null }, ...tables }, rpc }); }
describe("individually approved enrichment", () => {
  it.each([undefined, 0, 2, "1", true])("refuses inferred or invalid credit allowance: %s", async max => {
    const { prepareEnrichmentAction } = await import("./eddie-enrichment");
    await expect(prepareEnrichmentAction(dbFor(), { ...input, max_credits: max })).rejects.toMatchObject({ code: "manual_enrichment_details_invalid" });
  });
  it.each(["missing", "stale", "future", "wrong_cost"])("blocks an unverified price: %s", async mode => {
    const settings = config();
    if (mode === "missing") settings.manual_apollo_enrichment_rate_verified_at = null;
    if (mode === "stale") settings.manual_apollo_enrichment_rate_verified_at = new Date(Date.now() - 2 * 86400000).toISOString();
    if (mode === "future") settings.manual_apollo_enrichment_rate_verified_at = new Date(Date.now() + 86400000).toISOString();
    if (mode === "wrong_cost") settings.manual_apollo_enrichment_credit_cost = 2;
    const { prepareEnrichmentAction } = await import("./eddie-enrichment");
    await expect(prepareEnrichmentAction(dbFor(settings), input)).rejects.toMatchObject({ code: "manual_enrichment_rate_unverified" });
  });
  it("prepares an exact candidate and quote without saving or calling providers", async () => {
    const db = dbFor();
    const { prepareEnrichmentAction } = await import("./eddie-enrichment");
    const result = await prepareEnrichmentAction(db, input);
    expect(result.action).toMatchObject({ candidate_id: "c1", max_credits: 1, candidate_updated_at: candidate.updated_at });
    expect(result.confirmation.details.join(" ")).toContain("saves approval only");
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("does not treat an uncertain result as an approved retry", async () => {
    const db = dbFor(config(), { manual_apollo_enrichments: { data: { id: "r1", status: "uncertain" }, error: null } });
    const { prepareEnrichmentAction } = await import("./eddie-enrichment");
    for (const action of ["run_approved_apollo_enrichment", "recover_apollo_enrichment_result"]) await expect(prepareEnrichmentAction(db, { action_type: action, target_id: "r1" })).rejects.toMatchObject({ code: "manual_enrichment_request_unavailable" });
  });
  it("only recovers an unchanged saved response belonging to the confirming owner", async () => {
    const request = { id: "r1", status: "accepted", updated_at: "unchanged", approved_by: user.email, purpose: input.business_purpose };
    const db = dbFor(config(), { manual_apollo_enrichments: { data: request, error: null } }, { finalize_manual_apollo_enrichment: { data: { status: "completed" }, error: null } });
    const { prepareEnrichmentAction, runConfirmedEnrichmentAction } = await import("./eddie-enrichment");
    const prepared = await prepareEnrichmentAction(db, { action_type: "recover_apollo_enrichment_result", target_id: "r1" });
    await runConfirmedEnrichmentAction(db, user, "receipt", prepared.action);
    expect(db.rpc).toHaveBeenCalledWith("finalize_manual_apollo_enrichment", { p_request_id: "r1" });
    await expect(runConfirmedEnrichmentAction(db, { email: "another@example.invalid" }, "receipt", prepared.action)).rejects.toMatchObject({ code: "manual_enrichment_request_changed" });
  });
});
