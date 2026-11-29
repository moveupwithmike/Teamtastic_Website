// A successful transport is not proof that the report itself was returned.
export function roiReportAvailable(result) {
  const report = result?.data;
  const summary = report?.summary;
  const numbers = ["visitors", "leads", "qualified_leads", "discovery_calls", "proposals_sent", "deposits", "revenue", "spend_cents"];
  return Boolean(!result?.error && summary && typeof summary === "object" && !Array.isArray(summary)
    && numbers.every(key => (typeof summary[key] === "number" || (typeof summary[key] === "string" && summary[key].trim() !== "")) && Number.isFinite(Number(summary[key])))
    && Array.isArray(report.campaigns) && report.campaigns.every(row => row && typeof row === "object" && !Array.isArray(row)));
}
