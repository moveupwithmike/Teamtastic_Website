import "server-only";

// Called only after getOfficeDb has authorized the owner. Reads saved records;
// never promotes research to production, queues provider work or sends messages.
const PAGE_SIZE = 50;
const BLOCKED = new Set(["suppressed", "not_interested", "disqualified"]);

export async function loadResearchReviews(db, requestedPage = "1") {
  const parsed = Number(requestedPage);
  const page = Number.isSafeInteger(parsed) && parsed >= 1 && Number.isSafeInteger(parsed * PAGE_SIZE) ? parsed : 1;
  const unavailable = { ready: false, items: [], page, hasMore: false };
  try {
    const offset = (page - 1) * PAGE_SIZE;
    const tasks = await db.from("tasks")
      .select("id,prospect_id,title,status,due_at,assigned_to,source,updated_at")
      .eq("source", "manual_apollo_enrichment").in("status", ["open", "in_progress"])
      .order("due_at", { ascending: true, nullsFirst: false }).order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE);
    if (tasks.error || !Array.isArray(tasks.data)) return unavailable;
    const hasMore = tasks.data.length > PAGE_SIZE;
    const batch = tasks.data.slice(0, PAGE_SIZE);
    if (!batch.length) return { ready: true, items: [], page, hasMore };
    const ids = [...new Set(batch.flatMap(task => [task.id, task.prospect_id]).filter(Boolean))];
    const classifications = await db.from("production_record_classification_status")
      .select("record_type,record_id,classification").in("record_type", ["task", "prospect"])
      .in("record_id", ids).limit(ids.length * 2);
    if (classifications.error || !Array.isArray(classifications.data)) return unavailable;
    const explicit = await db.from("latest_production_record_classifications")
      .select("record_id,classification").eq("record_type", "task")
      .in("record_id", batch.map(task => task.id)).limit(batch.length);
    if (explicit.error || !Array.isArray(explicit.data)) return unavailable;
    const excludedTasks = new Set(explicit.data.filter(row => row.classification !== "research_seed").map(row => row.record_id));
    const research = new Set(classifications.data.filter(row => row.classification === "research_seed")
      .map(row => `${row.record_type}:${row.record_id}`));
    const eligible = batch.filter(task => task.source === "manual_apollo_enrichment"
      && ["open", "in_progress"].includes(task.status)
      && research.has(`task:${task.id}`) && research.has(`prospect:${task.prospect_id}`) && !excludedTasks.has(task.id));
    if (!eligible.length) return { ready: true, items: [], page, hasMore };
    const prospects = await db.from("prospects").select("id,full_name,score,status")
      .in("id", [...new Set(eligible.map(task => task.prospect_id))]);
    if (prospects.error || !Array.isArray(prospects.data)) return unavailable;
    const people = new Map(prospects.data.map(person => [person.id, person]));
    const items = eligible.flatMap(task => {
      const person = people.get(task.prospect_id);
      if (!person || BLOCKED.has(person.status)) return [];
      return [{ ...task, full_name: person.full_name, score: person.score }];
    });
    return { ready: true, items, page, hasMore };
  } catch {
    return unavailable;
  }
}
