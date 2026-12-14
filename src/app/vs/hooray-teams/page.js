import Link from "next/link";
import { ArrowRight, Check, X, Clock, Users, Mic } from "lucide-react";
import { STARTER_GAME_SHOW, hostedStartingPriceCopy, starterGameShowSummary } from "@/lib/pricing";

export const metadata = {
  alternates: {
    canonical: "https://www.teamtastic.events/vs/hooray-teams",
  },
  title: "Teamtastic vs Hooray Teams | Virtual Team Building Compared",
  description:
    "Compare Teamtastic and Hooray Teams using dated pricing sources, quote options, personalization, and hosted or self-service formats.",
  openGraph: {
    title: "Teamtastic vs Hooray Teams | Virtual Team Building Compared",
    description:
      "Compare published starting prices and event options, with links to the sources and details to confirm before booking.",
    url: "https://www.teamtastic.events/vs/hooray-teams",
  },
};

const rows = [
  { feature: "Starting prices published", teamtastic: true, hooray: true },
  { feature: "Online quote request", teamtastic: true, hooray: true },
  { feature: "Event personalization described", teamtastic: true, hooray: true },
  { feature: "Free self-service tier advertised", teamtastic: true, hooray: null },
];

export default function TeamtasticVsHoorayTeams() {
  return (
    <main className="flex flex-col min-h-screen bg-brand-dark">
      {/* Hero */}
      <section className="relative pt-24 pb-16 overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-purple-900/20 via-zinc-950 to-zinc-950" />
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-purple-400/40 bg-purple-950/60 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.15em] text-purple-200">
            Comparison
          </div>
          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-tight">
            Teamtastic vs <span className="text-brand-purple">Hooray Teams</span>
          </h1>
          <p className="text-lg text-zinc-400 max-w-2xl mx-auto">
            Both offer live-hosted virtual team building. Compare their published starting prices and
            event options, then confirm the details for your group before booking.
          </p>
          <Link
            href="/#quiz"
            className="inline-flex items-center justify-center gap-2 px-8 py-4 rounded-2xl text-base font-bold text-white bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 shadow-[0_0_25px_rgba(139,92,246,0.4)] transition-all duration-300 hover:-translate-y-1"
          >
            Get a Custom Quote <ArrowRight className="h-5 w-5" />
          </Link>
        </div>
      </section>

      {/* Pricing transparency */}
      <section className="py-16 md:py-20 bg-zinc-950/40 border-y border-white/5">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white text-center mb-4">
            What you actually pay
          </h2>
          <p className="text-zinc-400 text-center max-w-2xl mx-auto mb-12">
            Both providers publish starting prices. The final quote depends on your event and group.
            Hooray Teams describes an instant online quote process; Teamtastic&apos;s hosted packages
            offer an online quote request. A quote request does not reserve a date.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="glassmorphism rounded-2xl p-6 border border-purple-500/20 bg-purple-500/5">
              <h3 className="text-lg font-bold text-white mb-2">Teamtastic</h3>
              <Link href={STARTER_GAME_SHOW.path} className="text-sm font-semibold text-purple-200 underline underline-offset-4">{STARTER_GAME_SHOW.name}</Link>
              <p className="text-sm text-zinc-300 leading-relaxed">{starterGameShowSummary()}</p>
              <p className="text-sm text-zinc-400 mt-2">{hostedStartingPriceCopy()}</p>
            </div>
            <div className="glassmorphism rounded-2xl p-6 border border-white/5">
              <h3 className="text-lg font-bold text-white mb-2">Hooray Teams</h3>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Published group pricing starts at $249 for 1–20 attendees. Per-person options start at $25.
              </p>
              <p className="text-sm text-zinc-400 mt-2">
                Pricing varies by event and attendance. Their pricing page describes an instant quote.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Comparison table */}
      <section className="py-16 md:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white text-center mb-12">
            Side by side
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10">
                  <th scope="col" className="text-left py-4 px-4 text-zinc-400 font-semibold w-1/2">Feature</th>
                  <th scope="col" className="py-4 px-3 text-white font-bold text-center">
                    <span className="inline-block px-3 py-1 bg-purple-600 rounded-lg text-xs">Teamtastic</span>
                  </th>
                  <th scope="col" className="py-4 px-3 text-zinc-400 font-medium text-center text-xs">Hooray Teams</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rows.map((row) => (
                  <tr key={row.feature} className="hover:bg-white/[0.02] transition-colors">
                    <th scope="row" className="py-3.5 px-4 text-left font-normal text-zinc-300">{row.feature}</th>
                    {[row.teamtastic, row.hooray].map((val, i) => (
                      <td key={i} className="py-3.5 px-3 text-center">
                        <span className="inline-flex items-center justify-center gap-2 text-zinc-300">
                          {val !== null && (val ? <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-purple-400" /> : <X aria-hidden="true" className="h-4 w-4 shrink-0 text-zinc-400" />)}
                          {val === null ? "Check with provider" : val ? "Yes" : "No"}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-zinc-500 mt-6 text-center max-w-2xl mx-auto">
            Sources checked November 28, 2026: <a href="https://www.hoorayteams.com/pricing/" className="underline text-purple-300">Hooray Teams pricing</a> and <Link href="/pricing" className="underline text-purple-300">Teamtastic pricing</Link>.
            {" "}“Check with provider” means the source did not establish that detail; it does not mean unavailable.
            Prices and options can change. Confirm your selected event directly with the provider.
          </p>
        </div>
      </section>

      {/* Who hosts */}
      <section className="py-16 md:py-20 bg-zinc-950/40 border-y border-white/5">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white text-center mb-12">
            Who actually hosts your event
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="glassmorphism rounded-2xl p-6 border border-white/5">
              <Mic className="h-7 w-7 text-purple-400 mb-4" />
              <h3 className="text-base font-bold text-white mb-2">Meet your host</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                <Link href="/why-teamtastic" className="text-purple-300 hover:text-white underline">Learn about Teamtastic</Link>.
                {" "}If a particular host matters to you, confirm that person&apos;s availability with either provider before booking.
              </p>
            </div>
            <div className="glassmorphism rounded-2xl p-6 border border-white/5">
              <Clock className="h-7 w-7 text-pink-400 mb-4" />
              <h3 className="text-base font-bold text-white mb-2">Review your quote</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Check the event format, group size, personalization and availability in your quote.
                Starting prices do not establish the final cost or confirm a booking.
              </p>
            </div>
            <div className="glassmorphism rounded-2xl p-6 border border-white/5">
              <Users className="h-7 w-7 text-amber-400 mb-4" />
              <h3 className="text-base font-bold text-white mb-2">Choose your format</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Teamtastic advertises a free Self-Service Arcade tier for up to 10 players, which you host yourself.
                Ask either provider about previews of your chosen professionally hosted event.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 md:py-20">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <h2 className="text-3xl font-extrabold text-white">Find the right format for your team</h2>
          <p className="text-zinc-400">{hostedStartingPriceCopy()}</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/#quiz"
              className="inline-flex items-center justify-center gap-2 px-8 py-4 rounded-2xl text-base font-bold text-white bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 shadow-[0_0_25px_rgba(139,92,246,0.4)] transition-all duration-300 hover:-translate-y-1"
            >
              Get a Custom Quote <ArrowRight className="h-5 w-5" />
            </Link>
            <a
              href="https://teamtastic.games"
              className="inline-flex items-center justify-center gap-2 px-8 py-4 rounded-2xl text-base font-bold text-zinc-200 border border-white/10 bg-white/5 hover:bg-white/10 transition-all duration-300 hover:-translate-y-1"
            >
              Try a Free Game First
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
