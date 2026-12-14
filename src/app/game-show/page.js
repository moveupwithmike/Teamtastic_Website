import Link from "next/link";
import { ArrowRight, Brain, Keyboard, Zap } from "lucide-react";
import CorporateLeadForm from "@/components/CorporateLeadForm";
import { STARTER_GAME_SHOW, hostedStartingPriceCopy, starterGameShowSummary } from "@/lib/pricing";
import { EVENTS_OPEN_GRAPH } from "@/lib/events-seo";

const title = "Live Virtual Game Show for Small Teams | Teamtastic Events";
const description = `Book a ${STARTER_GAME_SHOW.minutes}-minute virtual game show with a live host for $${STARTER_GAME_SHOW.price} per group. Play three rounds of trivia, buzzer games, and other challenges with up to ${STARTER_GAME_SHOW.maxPlayers} players.`;

export const metadata = {
  title,
  description,
  alternates: { canonical: STARTER_GAME_SHOW.path },
  openGraph: { ...EVENTS_OPEN_GRAPH, title, description, url: STARTER_GAME_SHOW.path },
};

const rounds = [
  { title: "Trivia", description: "Compare answers on pop culture, general knowledge, and other familiar topics.", icon: Brain, href: "/games/trivia" },
  { title: "Buzz In", description: "Listen to the host’s prompt and race to hit the buzzer first.", icon: Zap, href: "/games/buzz-showdown" },
  { title: "Last Key Standing", description: "Type quickly and accurately to stay in the running.", icon: Keyboard, href: "/games/last-key-standing" },
];

export default function GameShowPage() {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: STARTER_GAME_SHOW.name,
    provider: { "@type": "Organization", name: "Teamtastic", url: "https://www.teamtastic.events" },
    offers: {
      "@type": "Offer",
      price: STARTER_GAME_SHOW.price,
      priceCurrency: "USD",
      description: starterGameShowSummary(),
    },
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <section className="border-b border-white/10 bg-gradient-to-br from-purple-950/60 via-zinc-950 to-pink-950/40 pb-16 pt-32 sm:pb-20 sm:pt-36">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div className="space-y-5">
            <h1 className="text-5xl font-extrabold tracking-tight sm:text-6xl">Game Show</h1>
            <div className="space-y-1 text-purple-200">
              <p className="text-2xl font-extrabold">${STARTER_GAME_SHOW.price} <span className="text-base font-semibold">per group</span></p>
              <p className="font-semibold">{STARTER_GAME_SHOW.minutes} minutes · Up to {STARTER_GAME_SHOW.maxPlayers} players</p>
            </div>
            <p className="max-w-lg text-lg leading-relaxed text-zinc-300">
              Three rounds of friendly competition, led by a live host. Players join in their browsers.
            </p>
            <div className="space-y-2">
              <Link href="#check-availability" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#D81B60] px-5 text-sm font-bold text-white transition-colors hover:bg-[#be185d]">
                Request a date <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <p className="text-sm text-zinc-300">Michael will reply within one business day.</p>
            </div>
          </div>
          <div className="rounded-3xl border border-purple-300/20 bg-zinc-950/65 p-6 sm:p-8">
            <h2 className="text-2xl font-bold">Rounds you might play</h2>
            <ul className="mt-3 divide-y divide-white/10">
              {rounds.map(({ title, description, icon: Icon, href }) => (
                <li key={title} className="flex gap-3 py-4">
                  <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-purple-300" />
                  <div>
                    <Link href={href} className="font-semibold text-white underline decoration-purple-400/60 underline-offset-4 hover:text-purple-200">{title}</Link>
                    <p className="mt-1 text-sm leading-relaxed text-zinc-300">{description}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-sm text-zinc-400">The lineup varies by show.</p>
          </div>
        </div>
      </section>

      <section id="check-availability" aria-labelledby="availability-heading" className="mx-auto grid max-w-6xl scroll-mt-24 gap-8 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-start lg:px-8">
        <div className="space-y-4">
          <h2 id="availability-heading" className="text-3xl font-extrabold">Choose a date for your show</h2>
          <p className="max-w-md leading-relaxed text-zinc-300">
            Send us your preferred date and headcount. Michael will reply within one business day with availability and booking details.
          </p>
          <p className="max-w-md leading-relaxed text-zinc-300">
            Planning for more than {STARTER_GAME_SHOW.maxPlayers} players or want company trivia? {hostedStartingPriceCopy()}
          </p>
          <Link href="/virtual-team-building#get-quote" className="inline-flex min-h-11 items-center gap-2 font-semibold text-purple-200 underline underline-offset-4 hover:text-white">
            Request a custom show <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
        <CorporateLeadForm
          starterGameShow
          source="virtual_team_building_money_page"
          entryPoint="starter_game_show"
          defaultOccasion="social-hour"
          eyebrow="Game Show availability"
          title="Request your date"
          successTitle="Your Game Show request is saved."
          successBody="Michael will follow up within one business day with availability and booking details."
          submitLabel="Request this date"
        />
      </section>
    </main>
  );
}
