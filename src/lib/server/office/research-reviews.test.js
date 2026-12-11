// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { loadResearchReviews } from "./research-reviews";
vi.mock("server-only", () => ({}));

/** @param {{tasks?: Array<{id: string, prospect_id: string, title?: string, source: string, status: string, assigned_to?: string}>, classifications?: Array<{record_type: string, record_id: string, classification: string | null}>, explicit?: Array<{record_id: string, classification: string}>, prospects?: Array<{id: string, full_name?: string, score?: number, status: string}>, failure?: string, throws?: string}} options */
function fixture({ tasks, classifications, explicit, prospects, failure, throws } = {}) {
  const savedTasks = tasks ?? [{ id: "t1", prospect_id: "p1", title: "Review saved research contact", source: "manual_apollo_enrichment", status: "open", assigned_to: "michael" }];
  const reads = [];
  const values = {
    tasks: savedTasks,
    production_record_classification_status: classifications ?? savedTasks.flatMap(t => [{ record_type: "task", record_id: t.id, classification: "research_seed" }, { record_type: "prospect", record_id: t.prospect_id, classification: "research_seed" }]),
    latest_production_record_classifications: explicit ?? [],
    prospects: prospects ?? [{ id: "p1", full_name: "Ashley QA", score: 60, status: "qualified" }],
  };
  const tables = Object.fromEntries(Object.entries(values).map(([table, data]) => [table, ({ calls }) => {
    reads.push({ table, calls });
    if (throws === table) throw Error("private connection detail");
    return { data: failure === table ? null : data, error: failure === table ? { message: "private database detail" } : null };
  }]));
  return { db: createSupabaseAdminMock({ tables }), reads };
}

it("reads saved open research without provider calls, mutations or production-queue changes", async () => {
  const { db, reads } = fixture();
  const result = await loadResearchReviews(db);
  expect(result).toMatchObject({ ready: true, page: 1, hasMore: false, items: [{ id: "t1", full_name: "Ashley QA", score: 60 }] });
  expect(db.rpc).not.toHaveBeenCalled();
  expect(reads.every(r => r.calls.every(c => !["insert", "update", "upsert", "delete"].includes(c.method)))).toBe(true);
  expect(reads[0].calls).toEqual(expect.arrayContaining([{ method: "eq", args: ["source", "manual_apollo_enrichment"] }, { method: "in", args: ["status", ["open", "in_progress"]] }]));
});
it.each(["task", "prospect"])("excludes test, production and unknown %s classifications", async type => {
  for (const classification of ["test_qa", "production", "legacy", null]) {
    const classifications = [{ record_type: "task", record_id: "t1", classification: "research_seed" }, { record_type: "prospect", record_id: "p1", classification: "research_seed" }].filter(c => c.record_type !== type || classification !== null).map(c => c.record_type === type ? { ...c, classification } : c);
    const { db } = fixture({ classifications });
    expect((await loadResearchReviews(db)).items).toEqual([]);
  }
});
it.each(["suppressed", "not_interested", "disqualified"])("excludes a %s research contact", async status => {
  const { db } = fixture({ prospects: [{ id: "p1", full_name: "Blocked QA", status }] });
  expect((await loadResearchReviews(db)).items).toEqual([]);
});
it("excludes missing contacts, completed tasks and unrelated task sources", async () => {
  const { db: missing } = fixture({ prospects: [] });
  expect((await loadResearchReviews(missing)).items).toEqual([]);
  for (const change of [{ status: "completed" }, { status: "cancelled" }, { source: "holiday_sla_escalation" }]) {
    const { db } = fixture({ tasks: [{ id: "t1", prospect_id: "p1", source: "manual_apollo_enrichment", status: "open", ...change }] });
    expect((await loadResearchReviews(db)).items).toEqual([]);
  }
});
it.each(["tasks", "production_record_classification_status", "latest_production_record_classifications", "prospects"])("keeps failure of %s distinct from no reviews", async table => {
  for (const mode of ["failure", "throws"]) {
    const { db } = fixture({ [mode]: table });
    expect(await loadResearchReviews(db)).toMatchObject({ ready: false, items: [] });
  }
});
it.each(["test_qa", "production", "unresolved"])("blocks explicit task label %s even when a research parent masks it in the rollup", async classification => {
  const { db } = fixture({ explicit: [{record_id:"t1",classification}] });
  expect((await loadResearchReviews(db)).items).toEqual([]);
});
it("shows an empty successful result without secondary lookups", async () => {
  const { db, reads } = fixture({ tasks: [] });
  expect(await loadResearchReviews(db)).toMatchObject({ ready: true, items: [], hasMore: false });
  expect(reads.map(r => r.table)).toEqual(["tasks"]);
});
it("paginates task batches in stable order even when every task in a batch is excluded", async () => {
  const tasks = Array.from({ length: 51 }, (_, i) => ({ id: `t${i}`, prospect_id: `p${i}`, source: "manual_apollo_enrichment", status: "open" }));
  const { db, reads } = fixture({ tasks, classifications: [] });
  expect(await loadResearchReviews(db, "2")).toMatchObject({ ready: true, page: 2, items: [], hasMore: true });
  expect(reads[0].calls).toEqual(expect.arrayContaining([{ method: "range", args: [50, 100] }, { method: "order", args: ["due_at", { ascending: true, nullsFirst: false }] }, { method: "order", args: ["id", { ascending: true }] }]));
  const ids = reads[1].calls.find(c => c.method === "in" && c.args[0] === "record_id").args[1];
  expect(ids).toHaveLength(100); // lookahead row belongs to the next batch
});
it.each(["bad", "0", "-1", "1.5", "Infinity", "9007199254740991"])("rejects invalid page %s", async page => {
  const { db } = fixture({ tasks: [] });
  expect((await loadResearchReviews(db, page)).page).toBe(1);
});
