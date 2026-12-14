import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Mic, Sparkles, Quote, ExternalLink } from "lucide-react";
import { hostedStartingPriceCopy } from "@/lib/pricing";

export const metadata = {
  alternates: {
    canonical: "https://www.teamtastic.events/about",
  },
  title: "Meet Michael, Founder & Master Emcee | Teamtastic",
  description:
    "Meet Michael, Teamtastic's founder and Master Emcee. Learn about his approach to hosted events and request a quote to confirm availability.",
  openGraph: {
    title: "Meet Michael, Founder & Master Emcee | Teamtastic",
    description:
      "Meet Teamtastic's founder, explore his approach to hosted events, and confirm host availability when requesting a quote.",
    url: "https://www.teamtastic.events/about",
    images: [{ url: "/teamtastic-og.png", width: 1200, height: 630, alt: "Teamtastic hosted events" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Meet Michael, Founder & Master Emcee | Teamtastic",
    description: "Meet Teamtastic's founder and request a hosted event quote to confirm availability.",
    images: ["/teamtastic-og.png"],
  },
};

export default function AboutPage() {
  return (
    <main className="flex flex-col min-h-screen bg-brand-dark">
      {/* Hero */}
      <section className="relative pt-24 pb-16 overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-purple-900/20 via-zinc-950 to-zinc-950" />
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-12 gap-10 items-center">
            <div className="md:col-span-5 flex justify-center md:justify-start">
              <div className="relative w-64 h-64 sm:w-72 sm:h-72 rounded-3xl overflow-hidden border border-white/10 shadow-[0_0_40px_rgba(139,92,246,0.25)]">
                <Image
                  src="/michael-host-emcee.png"
                  alt="Michael, founder and Master Emcee at Teamtastic"
                  fill
                  sizes="(min-width: 768px) 288px, 256px"
                  className="object-cover"
                  style={{ objectPosition: "center 30%" }}
                />
              </div>
            </div>
            <div className="md:col-span-7 text-center md:text-left space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-purple-400/40 bg-purple-950/60 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.15em] text-purple-200">
                <Mic className="h-3.5 w-3.5 text-amber-300" />
                Founder &amp; Master Emcee
              </div>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
                Hi, I&apos;m Michael.
              </h1>
              <p className="text-lg text-zinc-300 leading-relaxed max-w-xl mx-auto md:mx-0">
                I&apos;m Teamtastic&apos;s founder and a live event emcee. If you&apos;d like me to host your
                event, include that in your inquiry so we can confirm availability with your quote.
              </p>
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 pt-2">
                <Link
                  href="/#quiz"
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-bold text-white bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 shadow-[0_0_25px_rgba(139,92,246,0.4)] transition-all duration-300 hover:-translate-y-1"
                >
                  Request a Hosted Event Quote <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
                <a
                  href="https://www.linkedin.com/in/moveupwithmike"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-bold text-zinc-200 border border-white/10 bg-white/5 hover:bg-white/10 hover:text-white transition-all duration-300 hover:-translate-y-1"
                >
                  Connect on LinkedIn <ExternalLink aria-hidden="true" className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why I built this */}
      <section className="py-16 md:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-6">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">Why I built Teamtastic</h2>
          <div className="space-y-5 text-zinc-300 leading-relaxed">
            <p>
              Before Teamtastic, my career had already been built around one thing: creating experiences
              that keep people engaged. As a teacher, I learned how to read a room, pull people into an
              activity, and make learning feel less like a lecture and more like something you wanted to
              be part of. As a DJ and emcee, I learned how to bring the energy, work a crowd, create
              momentum, and turn an ordinary event into a moment people actually remembered.
            </p>
            <p>
              Over time, I realized those worlds weren&apos;t as different as they seemed. Whether I was
              standing in front of a classroom, behind a DJ booth, or holding a microphone at an event, the
              goal was always the same: get people involved, make them feel comfortable enough to
              participate, and give them a reason to walk away smiling.
            </p>
            <p>
              When more teams started working remotely, I saw a lot of virtual team-building experiences
              that technically checked the box — but didn&apos;t have that same spark. I didn&apos;t want to
              create another collection of games people clicked through on a screen. I wanted to bring the
              energy of a live game show, the connection of a great classroom, and the personality of a
              professional emcee into one experience.
            </p>
            <p>
              That became Teamtastic: a way to turn virtual team building into something interactive and
              genuinely memorable — not just another meeting on the calendar.
            </p>
            <p>
              A team that plays together stays together. That&apos;s the whole bet behind this.
            </p>
          </div>
        </div>
      </section>

      {/* What to expect */}
      <section className="py-16 md:py-20 bg-zinc-950/40 border-y border-white/5">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white text-center mb-12">
            Planning your hosted event
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="glassmorphism rounded-2xl p-6 border border-white/5">
              <Sparkles className="h-7 w-7 text-purple-400 mb-4" />
              <h3 className="text-base font-bold text-white mb-2">A real conversation first</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Tell us about your team, your goals and any inside jokes worth building in.
                We can discuss the planning details before you choose a hosted package.
              </p>
            </div>
            <div className="glassmorphism rounded-2xl p-6 border border-white/5">
              <Mic className="h-7 w-7 text-pink-400 mb-4" />
              <h3 className="text-base font-bold text-white mb-2">Confirm your host</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Ask for Michael when you request your quote. Your event confirmation should name
                your host and confirm their availability. The free Arcade tier is self-hosted.
              </p>
            </div>
            <div className="glassmorphism rounded-2xl p-6 border border-white/5">
              <Quote className="h-7 w-7 text-amber-400 mb-4" />
              <h3 className="text-base font-bold text-white mb-2">Personalize the experience</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                We can discuss company trivia, themes and inside jokes while planning your event.
                Your quote confirms which personalization options are included.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Real testimonial */}
      <section className="py-16 md:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <figure className="glassmorphism rounded-3xl p-8 md:p-10 border border-white/5 text-center space-y-6">
            <Quote className="h-8 w-8 text-purple-400 mx-auto" />
            <blockquote className="text-lg sm:text-xl text-zinc-100 font-medium italic leading-relaxed">
              <p>The energy was AMAZING! Everyone was engaged and involved. After the event, everyone talked about the event and asked me to schedule another session.</p>
            </blockquote>
            <figcaption>
              <p className="text-sm font-bold text-white">Leah McCord</p>
              <p className="text-xs text-zinc-500">Principal, Pittsburgh Public Schools</p>
              <p className="mt-2 text-xs text-zinc-400">Customer testimonial · excerpt</p>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 md:py-20 border-t border-white/5">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <h2 className="text-3xl font-extrabold text-white">Let&apos;s put together your event</h2>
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
