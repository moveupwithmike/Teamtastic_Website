import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, Brain, Keyboard, Zap } from "lucide-react";
import CorporateLeadForm from "@/components/CorporateLeadForm";
import { STARTER_GAME_SHOW, hostedStartingPriceCopy, starterGameShowSummary } from "@/lib/pricing";
import { EVENTS_OPEN_GRAPH } from "@/lib/events-seo";

const title = "Live Virtual Game Show for Small Teams | Teamtastic Events";
const description = `Book a ${STARTER_GAME_SHOW.minutes}-minute virtual game show with a live host for $${STARTER_GAME_SHOW.price} per group. Four rounds plus an optional Lightning Round for up to ${STARTER_GAME_SHOW.maxPlayers} players.`;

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

const agenda = [
  { time: "0–5 min", title: "Welcome & Icebreakers", description: "Michael greets players as they log in and gets the group talking." },
  { time: "5–10 min", title: "Housekeeping", description: "Michael covers how to play, the ground rules, and scoring." },
  { time: "10–20 min", title: "Round 1", description: "Introduce the game and play." },
  { time: "20–30 min", title: "Round 2", description: "Introduce the next game and play." },
  { time: "30–40 min", title: "Round 3", description: "Introduce the next game and play." },
  { time: "40–50 min", title: "Round 4", description: "Introduce the final full-length game and play." },
  {
    time: "50–55 min",
    title: "Round 5 · Lightning Round",
    description: "A quick bonus game if time allows.",
    optional: true,
    className: "border-l-yellow-300 bg-yellow-300/5",
  },
  {
    time: "55–60 min",
    title: "Olympic-Style Podium Reveal",
    description: "Michael reveals the final standings and celebrates the winners.",
    className: "border-l-purple-400 bg-purple-400/10",
  },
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
      description: `${starterGameShowSummary()}. ${STARTER_GAME_SHOW.format}`,
    },
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <section className="border-b border-white/10 bg-gradient-to-br from-purple-950/60 via-zinc-950 to-pink-950/40 pb-16 pt-32 sm:pb-20 sm:pt-36">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 sm:px-6 md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-10 lg:px-8">
          <div className="space-y-5">
            <h1 className="text-5xl font-extrabold tracking-tight sm:text-6xl">Game Show</h1>
            <div className="space-y-1 text-purple-200">
              <p className="text-2xl font-extrabold">${STARTER_GAME_SHOW.price} <span className="text-base font-semibold">per group</span></p>
              <p className="font-semibold">{STARTER_GAME_SHOW.minutes} minutes · Up to {STARTER_GAME_SHOW.maxPlayers} players</p>
            </div>
            <p className="max-w-lg text-lg leading-relaxed text-zinc-300">
              {STARTER_GAME_SHOW.format}
            </p>
            <p className="text-sm text-zinc-300">Players join in their browser. No downloads needed.</p>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <Link href="#check-availability" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#D81B60] px-5 text-sm font-bold text-white transition-colors hover:bg-[#be185d]">
                  Request a date <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
                <Link href="#sample-agenda" className="inline-flex min-h-12 items-center gap-2 text-sm font-bold text-purple-200 underline underline-offset-4 hover:text-white">
                  See the agenda <ArrowDown aria-hidden="true" className="h-4 w-4" />
                </Link>
              </div>
              <div className="flex items-center gap-2.5">
                <Image
                  src="/michael-host-emcee.png"
                  alt=""
                  width={36}
                  height={36}
                  className="size-9 shrink-0 rounded-full object-cover object-[48%_32%]"
                />
                <p className="text-sm text-zinc-300">Michael will reply within one business day.</p>
              </div>
            </div>
          </div>
          <figure>
            <Image
              src="/game-show-trivia-broadcast.webp"
              alt="Trivia Challenge on a bright game-show stage with instructions to listen, answer on your device, and score points."
              width={1200}
              height={675}
              sizes="(min-width: 1152px) 566px, (min-width: 768px) 50vw, calc(100vw - 32px)"
              loading="eager"
              className="h-auto w-full rounded-2xl border border-purple-300/30 bg-zinc-950 shadow-2xl"
            />
            <figcaption className="mt-3 flex flex-col gap-0.5 text-sm">
              <strong>A look inside the Teamtastic Game Show</strong>
              <span className="text-zinc-300">Trivia round intro · Shared screen</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <section id="sample-agenda" aria-labelledby="sample-agenda-heading" className="mx-auto grid max-w-6xl scroll-mt-24 items-start gap-8 px-4 pt-14 sm:px-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:px-8">
        <div>
          <h2 id="sample-agenda-heading" className="text-3xl font-extrabold">Sample {STARTER_GAME_SHOW.minutes}-minute agenda</h2>
          <ol role="list" className="mt-5 divide-y divide-white/10 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03]">
            {agenda.map(({ time, title, description, optional, className = "border-l-transparent" }) => (
              <li key={title} className={`grid grid-cols-[4.75rem_minmax(0,1fr)] gap-3 border-l-4 px-3 py-3 sm:grid-cols-[6rem_minmax(0,1fr)] sm:px-5 ${className}`}>
                <span className="pt-0.5 text-sm font-semibold tabular-nums text-purple-200">{time}</span>
                <div>
                  <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold">
                    {title}
                    {optional && <span className="rounded-full border border-yellow-300/40 bg-yellow-300/10 px-2 py-0.5 text-xs font-bold text-yellow-200">Optional</span>}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-zinc-300">{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <aside aria-labelledby="game-rounds-heading" className="rounded-3xl border border-purple-300/20 bg-zinc-950/65 p-6 sm:p-8">
          <h2 id="game-rounds-heading" className="text-2xl font-bold">Rounds you might play</h2>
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
        </aside>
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
