"use client";

import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, LockKeyhole, Search } from "lucide-react";

const tiers = [
  { n: 1, title: "Named on provider bookings", detail: "Another provider listed them as a booking contact for an event you hosted.", color: "text-rose-300", dot: "bg-rose-400" },
  { n: 2, title: "Multiple events", detail: "Listed as a contact for events you hosted on different dates.", color: "text-orange-300", dot: "bg-orange-400" },
  { n: 3, title: "Event contacts and support", detail: "Named as an event contact or involved in logistics, invoicing or payment.", color: "text-yellow-200", dot: "bg-yellow-300" },
  { n: 4, title: "Needs review", detail: "Verify their identity or event role. Keep existing holds in place.", color: "text-sky-300", dot: "bg-sky-400" },
];
const matchLabels = { email: "Email matched", name: "Name matched", unavailable: "Source unavailable", unmatched: "No direct match" };
const dateFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const dateLabel = day => dateFormat.format(new Date(day + "T12:00:00Z"));
const control = "rounded-xl border border-white/15 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-purple-300";
const pageSize = 20;

function Contact({ row }) {
  const tier = tiers[row.tier - 1];
  return (
    <details className="group">
      <summary className="grid cursor-pointer list-none items-center gap-3 px-4 py-4 hover:bg-white/[0.035] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-purple-300 sm:px-5 lg:grid-cols-[1.1fr_1fr_1.45fr_24px] lg:gap-5 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 wrap-anywhere">
          <span className="block font-semibold text-white">{row.person}</span>
          <span className="text-sm text-slate-300">{row.company}</span>
        </div>
        <div>
          <p className="text-sm font-medium text-slate-100">{row.activity}</p>
          <p className="text-xs leading-5 text-slate-400">{dateLabel(row.date)} · You hosted for {row.partner}</p>
        </div>
        <div>
          <p className={`text-xs font-semibold ${tier.color}`}>Tier {tier.n} · {tier.title}{row.held && " · On hold"}</p>
          <p className="mt-1 text-sm leading-5 text-slate-300">
            {row.tier === 1 && row.relatedDate
              ? `Listed as the booking contact for another event you hosted on ${dateLabel(row.relatedDate)}.`
              : row.reason}
          </p>
        </div>
        <span className="flex items-center gap-1 text-xs text-slate-400">
          <span className="lg:hidden">Source details</span>
          <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
        </span>
      </summary>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-slate-950/80 px-5 py-4 text-sm text-slate-300">
        <span>Contacts sheet · Row {row.id}</span>
        <span>{matchLabels[row.match] || "Unverified"}</span>
        {row.group && <span>Company group {row.group}</span>}
        {row.tier === 2 && row.relatedDate && <span>Other event you hosted · {dateLabel(row.relatedDate)}</span>}
        <span className="text-slate-400">Contact permission has not been established.</span>
      </div>
    </details>
  );
}

export default function HostedReview({ rows }) {
  const [tier, setTier] = useState(0);
  const [query, setQuery] = useState("");
  const [partner, setPartner] = useState("");
  const [sort, setSort] = useState("priority");
  const [held, setHeld] = useState(false);
  const [page, setPage] = useState(0);
  const partners = [...new Set(rows.map(row => row.partner))].sort();
  const term = query.trim().toLowerCase();
  const filtered = rows.filter(row =>
    (!partner || row.partner === partner) && (!held || row.held)
    && [row.person, row.company, row.activity, row.date, row.partner, row.id].join(" ").toLowerCase().includes(term));
  const matches = filtered.filter(row => !tier || tier === row.tier).sort((a, b) => {
    const priority = sort === "priority" ? a.tier - b.tier : sort === "company" ? a.company.localeCompare(b.company) : 0;
    return priority || b.date.localeCompare(a.date) || a.id - b.id;
  });
  const start = page * pageSize;
  const end = Math.min(start + pageSize, matches.length);
  function reset() {
    setTier(0); setQuery(""); setPartner(""); setHeld(false); setSort("priority"); setPage(0);
  }
  return (
    <section className="ph-no-capture ph-mask space-y-6" data-private="true">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.17em] text-purple-300">Eddy · Private review</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-white">Warm Prospects</h2>
          <p className="mt-2 text-base font-medium text-slate-100">Events you hosted for other providers</p>
          <p className="mt-1 text-sm text-slate-300">{rows.length} potential warm prospects · {new Set(rows.map(r => r.group).filter(Boolean)).size} company labels · {rows.filter(r => r.held).length} on hold</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-teal-300/25 bg-teal-300/10 px-4 py-2 text-sm font-semibold text-teal-200">
          <LockKeyhole size={15} aria-hidden="true" /> Outreach disabled
        </span>
      </div>
      <p className="max-w-4xl text-sm leading-6 text-slate-300">
        These contacts are here for future review. Eddy keeps them separate from Teamtastic customers, bookings, active deals, forecasts and campaigns.
        Tiers describe each person’s role in those events. Buying authority and current interest remain unconfirmed.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Filter by tier">
        {tiers.map(t => (
          <button key={t.n} type="button" aria-pressed={tier === t.n}
            onClick={() => { setTier(tier === t.n ? 0 : t.n); setPage(0); }}
            className={`flex flex-col items-start rounded-2xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-purple-300 sm:p-5 ${tier === t.n ? "border-purple-400 bg-purple-400/15 ring-1 ring-purple-400" : "border-white/10 bg-slate-900/80 hover:border-white/30"}`}>
            <span className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${t.color}`}><span className={`size-2 rounded-full ${t.dot}`} />Tier {t.n}</span>
            <strong className="my-2 block text-3xl tabular-nums text-white">{filtered.filter(row => row.tier === t.n).length}</strong>
            <span className="block text-sm font-semibold text-white">{t.title}</span>
            <span className="mt-1 block text-xs text-slate-400">{t.detail}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 basis-full sm:min-w-64 sm:flex-1">
          <Search size={16} aria-hidden="true" className="absolute top-3.5 left-3 text-slate-400" />
          <input type="search" autoComplete="off" aria-label="Search contacts" placeholder="Contact, company, event or date" value={query}
            onChange={e => { setQuery(e.target.value); setPage(0); }} className={`${control} w-full pl-10!`} />
        </label>
        <select aria-label="Event provider" className={control} value={partner} onChange={e => { setPartner(e.target.value); setPage(0); }}>
          <option value="">All providers</option>{partners.map(p => <option key={p}>{p}</option>)}
        </select>
        <select aria-label="Sort contacts" className={control} value={sort} onChange={e => { setSort(e.target.value); setPage(0); }}>
          <option value="priority">Tier, then newest</option><option value="recent">Newest first</option><option value="company">Company A–Z</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={held} onChange={e => { setHeld(e.target.checked); setTier(0); setPage(0); }} />On hold only</label>
        <button type="button" onClick={reset} className="p-2 text-sm font-semibold text-purple-200 hover:underline">Reset</button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/55">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.035] px-5 py-3">
          <p role="status" className="text-sm font-medium text-white">{tier ? "Tier " + tier : "All tiers"} · {matches.length ? `${start + 1}–${end} of ${matches.length}` : "No matches"}</p>
          <nav className="flex gap-2" aria-label="Review pages">
            <button type="button" className="rounded-lg border border-white/15 p-2 disabled:opacity-35" aria-label="Previous page" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
            <button type="button" className="rounded-lg border border-white/15 p-2 disabled:opacity-35" aria-label="Next page" disabled={end >= matches.length} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
          </nav>
        </div>
        <div className="divide-y divide-white/10">
          {matches.slice(start, end).map(row => <Contact key={row.id} row={row} />)}
          {!matches.length && <p className="p-8 text-center text-slate-300">No contacts match these filters. Reset to see the full review.</p>}
        </div>
      </div>
    </section>
  );
}
