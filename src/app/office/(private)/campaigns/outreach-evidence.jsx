import { validEvidenceUrl } from "@/lib/server/office/sales-workspace";
import { formatDate } from "../../office-ui";
export default function OutreachEvidence({ evidence }) {
  if (!Array.isArray(evidence) || !evidence.length) return null;
  return <details className="mt-3 rounded-lg border border-white/10 p-3 text-sm"><summary className="cursor-pointer">Evidence behind this draft</summary>
    {evidence.map((item, index) => <div key={item.signal_id || index} className="mt-2 space-y-1"><p>{item.evidence}</p>
      {item.intent_kind && <p className="text-slate-400">{item.intent_kind.replaceAll("_", " ")} · observed {formatDate(item.observed_at)} · expires {formatDate(item.expires_at)}</p>}
      {validEvidenceUrl(item.source_url) && <a href={validEvidenceUrl(item.source_url)} target="_blank" rel="noreferrer" className="text-purple-200 underline">Review source</a>}
    </div>)}
  </details>;
}
