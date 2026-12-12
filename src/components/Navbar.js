"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Menu, X, Gamepad2, Users, CreditCard, Sparkles, LogIn, Star, BookOpen, PenLine, UserCircle } from "lucide-react";

const navLinks = [
  { href: "/virtual-team-building", label: "Virtual Team Building", icon: Users, iconColor: "text-emerald-400" },
  { href: "/#games", label: "Games", icon: Gamepad2, iconColor: "text-purple-400" },
  { href: "/why-teamtastic", label: "Why Teamtastic", icon: Star, iconColor: "text-amber-400" },
  { href: "/about", label: "About Michael", icon: UserCircle, iconColor: "text-cyan-400" },
  { href: "/resources", label: "Resources", icon: BookOpen, iconColor: "text-sky-400" },
  { href: "/blog", label: "Blog", icon: PenLine, iconColor: "text-zinc-400" },
  { href: "/pricing", label: "Pricing", icon: CreditCard, iconColor: "text-pink-400" },
];

const familyNavLinks = [
  { href: "#games", label: "Game Nights" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#occasions", label: "Occasions" },
  { href: "#about", label: "About Us" },
  { href: "#reviews", label: "Reviews" },
  { href: "#faq", label: "FAQ" }
];

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuButtonRef = useRef(null);
  const pathname = usePathname();
 
  const isExperiencesPage = pathname === "/team-experiences";
  const isFamilyPage = pathname === "/virtual-family-game-night";
  // On the booking page itself, the nav CTA would divert visitors away from
  // the scheduler into the quiz funnel — hide it there.
  const isBookPage = pathname === "/book";
 
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      onKeyDown={(event) => {
        if (event.key === "Escape" && isOpen) {
          setIsOpen(false);
          menuButtonRef.current?.focus();
        }
      }}
      className={`sticky top-0 z-50 w-full transition-all duration-300 ${
        isFamilyPage
          ? "bg-zinc-950/95 border-b border-white/5 py-3 shadow-md"
          : scrolled ? "glassmorphism shadow-lg py-3" : "bg-transparent border-b border-transparent py-5"
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          {/* Logo & Wordmark */}
          <div className="flex shrink-0 items-center">
            <Link href="/" aria-label="Teamtastic home" className="flex items-center gap-3 group">
              <Image 
                src="/logo-highfive-transparent.png" 
                width={120}
                height={120}
                className="h-[60px] w-auto opacity-95 group-hover:opacity-100 transition-all hover:scale-105" 
                alt="Teamtastic Logo" 
              />
              <span className="hidden sm:inline text-xl font-extrabold tracking-tight text-white group-hover:text-brand-pink transition-colors font-sans">
                Teamtastic
              </span>
            </Link>
          </div>

          {/* Desktop Navigation - Hidden on landing page for optimized conversion */}
          {!isExperiencesPage && (
            <nav aria-label="Primary navigation" className="hidden xl:flex items-center gap-3">
              {(isFamilyPage ? familyNavLinks : navLinks).map(({ href, label, icon: Icon, iconColor }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={pathname === href ? "page" : undefined}
                  className="whitespace-nowrap text-sm font-medium text-zinc-300 hover:text-white transition-colors flex items-center gap-1.5"
                >
                  {Icon && <Icon className={`h-3.5 w-3.5 ${iconColor}`} />}
                  {label}
                </Link>
              ))}
            </nav>
          )}

          {/* Action CTAs */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            {!isExperiencesPage && !isFamilyPage && (
              <a
                href="https://www.teamtastic.games/HostLogin"
                className="hidden xl:flex whitespace-nowrap text-sm font-medium text-zinc-300 hover:text-white transition-colors items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-white/5"
              >
                <LogIn className="h-4 w-4 text-purple-400" />
                Host Login
              </a>
            )}
            {isFamilyPage ? (
              <button
                onClick={() => window.dispatchEvent(new CustomEvent("open-family-concierge"))}
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider text-white bg-emerald-600 hover:bg-emerald-500 hover:scale-[1.02] shadow-[0_0_15px_rgba(16,185,129,0.3)] transition-all duration-300 cursor-pointer"
              >
                <span className="sm:hidden">Plan your event</span>
                <span className="hidden sm:inline">Start Your Conversation with Michael</span>
              </button>
            ) : isBookPage ? null : (
              <Link
                href="/#quiz"
                className="relative inline-flex whitespace-nowrap items-center gap-1.5 px-3 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 shadow-[0_0_15px_rgba(139,92,246,0.3)] hover:shadow-[0_0_20px_rgba(236,72,153,0.5)] transition-all duration-300 hover:-translate-y-0.5 active:translate-y-0"
              >
                {isExperiencesPage ? (
                  "BOOK YOUR EVENT"
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-amber-300 animate-pulse" />
                    Book an Event
                  </>
                )}
              </Link>
            )}
          </div>

          {/* Mobile Menu Button - Hidden on experiences page */}
          {!isExperiencesPage && (
            <div className="xl:hidden">
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="inline-flex items-center justify-center p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400"
                aria-label="Toggle Menu"
                aria-expanded={isOpen}
                aria-controls="mobile-primary-navigation"
              >
                {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Drawer - Hidden on experiences page */}
      {!isExperiencesPage && (
        <div id="mobile-primary-navigation" hidden={!isOpen} className="xl:hidden max-h-[calc(100dvh-7rem)] overflow-y-auto glassmorphism border-t border-white/5 px-4 pt-4 pb-6 space-y-4 shadow-2xl">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {(isFamilyPage ? familyNavLinks : navLinks).map(({ href, label, icon: Icon, iconColor }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                onClick={() => setIsOpen(false)}
                className="text-base font-medium text-zinc-300 hover:text-white transition-colors py-2.5 px-2 rounded-lg hover:bg-white/5 flex items-center gap-2"
              >
                {Icon && <Icon className={`h-5 w-5 ${iconColor}`} />}
                {label}
              </Link>
            ))}
          </nav>
          <hr className="border-white/5" />
          <div className="flex flex-col gap-3">
            {!isFamilyPage && (
              <a
                href="https://www.teamtastic.games/HostLogin"
                className="w-full flex h-11 items-center justify-center gap-2 rounded-xl border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5 text-sm font-medium transition-colors"
              >
                <LogIn className="h-4 w-4 text-purple-400" />
                Host Login
              </a>
            )}
            {isFamilyPage ? (
              <button
                onClick={() => {
                  setIsOpen(false);
                  window.dispatchEvent(new CustomEvent("open-family-concierge"));
                }}
                className="w-full flex h-11 items-center justify-center gap-2 rounded-xl text-xs font-bold uppercase tracking-wider text-white bg-emerald-600 hover:bg-emerald-500 transition-colors cursor-pointer"
              >
                Start Your Conversation
              </button>
            ) : isBookPage ? null : (
              <Link
                href="/#quiz"
                onClick={() => setIsOpen(false)}
                className="w-full flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 transition-colors"
              >
                <Sparkles className="h-4 w-4 text-amber-300" />
                Book an Event
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
