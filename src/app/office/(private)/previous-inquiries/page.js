import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { hostedOwner } from "@/lib/server/office/hosted-review";
import { levels, loadPreviousInquiries } from "@/lib/server/office/previous-inquiries";
import { Breakdown, ReadOnlyLabel, colors } from "./summary";

export const dynamic = "force-dynamic";
export const metadata = { title: "Previous Inquiries | Eddy" };

const date = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const timestamp = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });

function Inquiry({ row }) {
  return (
    <details className="group overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60 open:border-purple-400/40">
      <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 p-5 hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:-outline-offset-4 md:grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)_auto] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 wrap-anywhere">
          <span className="block text-lg font-semibold text-white">{row.name}</span>
          <span className="block text-sm text-slate-300">{row.company}</span>
          <span className="mt-1 block text-xs text-slate-400">First inquiry · <time dateTime={row.first}>{date.format(new Date(row.first))}</time></span>
        </span>
        <span className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:col-start-2 md:row-start-1">
          <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${colors[row.confidence]}`}>{levels[row.confidence]}</span>
          <span className="mt-1.5 block text-sm leading-relaxed text-slate-300">{row.basis}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-purple-200">
          History <ChevronDown aria-hidden="true" size={17} className="group-open:rotate-180" />
        </span>
      </summary>
      <div className="border-t border-white/10 bg-slate-950/40 p-5">
        <h3 className="mb-4 font-semibold">Inquiry history <span className="ml-1 text-xs font-normal text-slate-400">Eastern time</span></h3>
        <ol className="ml-1.5 border-l border-slate-700">
          {row.events.map((event, index) => (
            <li key={index} className="relative grid gap-1 pb-5 pl-5 last:pb-0 sm:grid-cols-[13rem_minmax(0,1fr)]">
              <span aria-hidden="true" className="absolute -left-1 top-1.5 h-2 w-2 rounded-full bg-purple-300" />
              <time dateTime={event.at} className="text-sm text-slate-400">{timestamp.format(new Date(event.at))}</time>
              <div className="wrap-anywhere text-sm">
                <p className="font-semibold">{event.label}{event.status && <span className="ml-2 font-normal text-slate-400">{event.status}</span>}</p>
                {event.detail && <p className="mt-1 text-slate-300">{event.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}

export default async function PreviousInquiriesPage() {
  const user = await requireOfficeUser();
  if (!hostedOwner(user)) notFound();
  const rows = await loadPreviousInquiries(getSupabaseAdmin(), { history: true });
  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <Link href="/office/command-center" className="inline-flex items-center gap-2 text-sm text-purple-200 hover:underline">
        <ArrowLeft size={16} aria-hidden="true" /> Dashboard
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-3xl font-bold">Previous Inquiries</h2>
        <ReadOnlyLabel />
      </div>
      <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
        These past requests are separate from active deals and Warm Prospects. Confidence reflects how strongly the records support a genuine inquiry. Buying intent and attendance remain unconfirmed.
      </p>
      {!rows ? <p role="alert" className="rounded-xl border border-amber-400/30 p-5 text-amber-200">The full inquiry history could not be verified. Refresh to try again.</p>
        : rows.length === 0 ? <p>No previous inquiries to review.</p> : <>
          <Breakdown rows={rows} />
          <div className="space-y-3">{rows.map(row => <Inquiry key={row.id} row={row} />)}</div>
        </>}
    </section>
  );
}
