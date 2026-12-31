import Link from "next/link";
import { Archive, ArrowRight, LockKeyhole } from "lucide-react";
import { levels, loadPreviousInquiries } from "@/lib/server/office/previous-inquiries";

export const colors = {
  high: "bg-teal-400/10 text-teal-200 ring-teal-300/20",
  probable: "bg-sky-400/10 text-sky-200 ring-sky-300/20",
  unverified: "bg-amber-400/10 text-amber-200 ring-amber-300/20",
};

export function Breakdown({ rows }) {
  if (!rows) return <p role="alert" className="text-sm text-amber-200">Inquiry counts unavailable. Refresh to try again.</p>;
  return (
    <ul className="flex flex-wrap items-center gap-2 text-sm" aria-label="Inquiry confidence">
      <li className="mr-1 font-semibold text-white">{rows.length} {rows.length === 1 ? "inquiry" : "inquiries"}</li>
      {Object.entries(levels).map(([key, label]) => (
        <li key={key} className={`rounded-full px-3 py-1 ring-1 ring-inset ${colors[key]}`}>
          <strong>{rows.filter(row => row.confidence === key).length}</strong> {label}
        </li>
      ))}
    </ul>
  );
}

export function ReadOnlyLabel() {
  return <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
    <LockKeyhole size={14} aria-hidden="true" /> Read only · Outreach disabled
  </span>;
}

export default async function InquirySummary({ db }) {
  const rows = await loadPreviousInquiries(db);
  return (
    <section aria-labelledby="inquiry-title" className="flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-white/10 bg-slate-900/60 p-5 sm:p-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h3 id="inquiry-title" className="flex items-center gap-2 text-xl font-bold">
            <Archive size={20} className="text-purple-300" aria-hidden="true" /> Previous Inquiries
          </h3>
          <ReadOnlyLabel />
        </div>
        <p className="text-sm text-slate-300">Past Teamtastic requests, separate from active deals and Warm Prospects.</p>
        <Breakdown rows={rows} />
      </div>
      <Link href="/office/previous-inquiries" prefetch={false} className="inline-flex items-center gap-2 rounded-xl bg-purple-400/10 px-4 py-3 text-sm font-semibold text-purple-200 ring-1 ring-inset ring-purple-400/30 hover:bg-purple-400/20 focus-visible:outline-2">
        Review inquiries <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </section>
  );
}
