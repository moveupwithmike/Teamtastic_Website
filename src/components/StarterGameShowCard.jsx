import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { STARTER_GAME_SHOW, starterGameShowSummary } from "@/lib/pricing";

export default function StarterGameShowCard() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-purple-400/25 bg-gradient-to-br from-purple-950/70 via-zinc-950 to-pink-950/50 p-6 sm:p-8 md:flex-row md:items-center">
        <div>
          <h2 className="text-2xl font-extrabold text-white">{STARTER_GAME_SHOW.name}</h2>
          <p className="mt-2 text-sm font-semibold text-purple-200">{starterGameShowSummary()}</p>
          <p className="mt-2 text-sm text-zinc-300">
            A live host leads three rounds that may include Trivia, Buzz In, and Last Key Standing.
          </p>
        </div>
        <Link
          href={STARTER_GAME_SHOW.path}
          className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#D81B60] px-5 text-sm font-bold text-white transition hover:bg-pink-600"
        >
          Explore the Game Show <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}
