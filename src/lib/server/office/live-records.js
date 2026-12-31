export function createLiveRecordFilter({ classifications = [], reportingSince = null, ready = true } = {}) {
  const reportingSinceMs = reportingSince ? Date.parse(reportingSince) : 0;
  const index = new Map(classifications.map((row) => [`${row.record_type}:${row.record_id}`, row]));

  function isAfterBaseline(value) {
    if (!reportingSinceMs) return true;
    const timestamp = Date.parse(value || "");
    return Number.isFinite(timestamp) && timestamp >= reportingSinceMs;
  }

  function isProductionId(recordType, recordId) {
    if (!ready || !recordId) return false;
    return index.get(`${recordType}:${recordId}`)?.classification === "production";
  }

  function wasPromotedAfterBaseline(recordType, recordId) {
    if (!reportingSinceMs) return false;
    const timestamp = Date.parse(index.get(`${recordType}:${recordId}`)?.classified_at || "");
    return Number.isFinite(timestamp) && timestamp >= reportingSinceMs;
  }

  function isLiveId(recordType, recordId, createdAt) {
    return isProductionId(recordType, recordId)
      && (isAfterBaseline(createdAt) || wasPromotedAfterBaseline(recordType, recordId));
  }

  function isLiveRecord(recordType, row) {
    return Boolean(row?.id) && isLiveId(recordType, row.id, row.created_at);
  }

  return { ready, reportingSince, isAfterBaseline, isProductionId, isLiveId, isLiveRecord };
}

// The view resolves linked records before ordering or truncating the sample.
export function loadOpenSalesTasks(db, limit) {
  return db.from("eddy_sales_tasks")
    .select("id,prospect_id,title,description,status,priority,due_at,source,created_at", { count: "exact" })
    .in("status", ["open", "in_progress"])
    .order("sales_rank").order("due_at", { ascending: true, nullsFirst: false }).order("id")
    .limit(limit);
}

export async function loadRecordClassifications(db, recordTypes) {
  const rows = [];
  const seen = new Set();
  const unavailable = { data: null, error: true };
  let expected;
  for (;;) {
    const { data, count, error } = await db.from("production_record_classification_status")
      .select("record_type,record_id,classification,classified_at", { count: "exact" })
      .in("record_type", recordTypes)
      .order("record_type").order("record_id").range(rows.length, rows.length + 499);
    if (error || !Array.isArray(data) || count === null) return unavailable;
    expected ??= count;
    if (expected !== count) return unavailable;
    for (const row of data) {
      const key = row.record_type + ":" + row.record_id;
      if (!row.record_id || !row.record_type || seen.has(key)) return unavailable;
      seen.add(key);
      rows.push(row);
    }
    if (rows.length === expected || (expected === undefined && data.length < 500)) return { data: rows, error: null };
    if (!data.length || rows.length > expected) return unavailable;
  }
}

export async function loadLiveRecordFilter(db, recordTypes) {
  const [configResult, classificationsResult] = await Promise.all([
    db.from("system_config").select("sales_reporting_since").eq("id", true).maybeSingle(),
    loadRecordClassifications(db, recordTypes),
  ]);
  const ready = !configResult.error && !classificationsResult.error;
  return createLiveRecordFilter({
    classifications: classificationsResult.data || [],
    reportingSince: configResult.data?.sales_reporting_since || null,
    ready,
  });
}
