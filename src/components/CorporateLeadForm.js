"use client";

import { startTransition, useCallback, useState } from "react";
import { ArrowRight, Calendar, Check, Loader2 } from "lucide-react";
import TurnstileWidget from "@/components/TurnstileWidget";
import { captureLead, createSubmissionId } from "@/lib/lead-client";
import { track } from "@/lib/analytics";
import CheckoutButton from "@/components/CheckoutButton";
import BookingCallLink from "@/components/BookingCallLink";
import HostLanguageField from "@/components/HostLanguageField";
import { STARTER_GAME_SHOW, starterGameShowSummary } from "@/lib/pricing";

const fieldStyle = "h-12 rounded-xl border border-white/10 bg-zinc-900 px-4 text-white";

const initialForm = {
  name: "",
  email: "",
  company: "",
  teamSize: "",
  occasion: "",
  vibe: "",
  preferredEventDate: "",
  alternateEventDate: "",
  timeZone: "",
  preferredTime: "",
  budgetRange: "",
  packageInterest: "",
  phone: "",
  decisionTimeline: "",
  hostLanguage: "",
};

export default function CorporateLeadForm({
  isFamily = false,
  starterGameShow = false,
  source = isFamily ? "michael_family_concierge" : "michael_event_concierge",
  entryPoint = isFamily ? "family_landing_inline" : "corporate_landing_inline",
  eyebrow = isFamily ? "Fast family check" : "Fast event check",
  title = "Get availability and pricing",
  subtitle = isFamily
    ? "$35 per person · $250 minimum · $100 reserves your date"
    : "$35 per person · $350 minimum · $200 reserves your date",
  successTitle = isFamily ? "Your game night request is saved." : "Your event brief is saved.",
  successBody = "Michael will follow up within one business day. You can reserve your date now or choose a planning call.",
  submitLabel = "Check availability",
  depositLabel = isFamily ? "Reserve with $100 deposit" : "Reserve with $200 deposit",
  defaultOccasion = "",
  holidayQualification = false,
  defaultTeamSize = "",
  testRecipient = "",
  sendTestConfirmationAction = null,
} = {}) {
  const testMode = starterGameShow && Boolean(sendTestConfirmationAction);
  const [form, setForm] = useState({
    ...initialForm,
    occasion: defaultOccasion,
    teamSize: defaultTeamSize,
    packageInterest: starterGameShow ? STARTER_GAME_SHOW.packageInterest : "",
  });
  const [submissionId, setSubmissionId] = useState(() => createSubmissionId());
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const handleToken = useCallback((token) => setTurnstileToken(token), []);

  const update = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  async function submit(event) {
    event.preventDefault();
    // Native date pickers/autofill can commit a displayed value before React's
    // change handler runs. Submit the successful form controls themselves.
    const controls = new FormData(event.currentTarget);
    const submitted = Object.fromEntries(Object.keys(initialForm).map((key) => [
      key, controls.has(key) ? String(controls.get(key)) : form[key],
    ]));
    setForm((current) => ({ ...current, ...submitted }));
    if (testMode) {
      if (status === "submitting") return;
      setStatus("submitting");
      setError("");
      startTransition(async () => {
        try {
          const result = await sendTestConfirmationAction({
            submissionId,
            name: submitted.name,
            preferredEventDate: submitted.preferredEventDate,
            teamSize: submitted.teamSize,
          });
          setStatus(result.success ? "success" : "idle");
          if (!result.success) setError(result.message);
        } catch {
          setError("The test confirmation could not be sent. Please try again.");
          setStatus("idle");
        }
      });
      return;
    }
    if (!turnstileToken) {
      setError("Please complete secure verification.");
      return;
    }
    setStatus("submitting");
    setError("");
    track("lead_submit_attempted", {
      source,
      team_size: form.teamSize,
      occasion: form.occasion,
      vibe: form.vibe,
    });
    try {
      await captureLead({
        submissionId,
        source,
        ...submitted,
        company: isFamily ? "" : submitted.company,
        groupName: isFamily ? submitted.company : "",
        turnstileToken,
        context: {
          entry_point: entryPoint,
          audience_type: isFamily ? "family" : "corporate",
          preferredEventDate: submitted.preferredEventDate || null,
          alternateEventDate: submitted.alternateEventDate || null,
          timeZone: submitted.timeZone || null,
          preferredTime: submitted.preferredTime || null,
          budgetRange: submitted.budgetRange || null,
          packageInterest: submitted.packageInterest || null,
          decisionTimeline: submitted.decisionTimeline || null,
        },
      });
      setStatus("success");
      track("lead_captured", {
        source,
        team_size: form.teamSize,
        occasion: form.occasion,
        vibe: form.vibe,
      });
    } catch (leadError) {
      setError(leadError.message || "We couldn't save your details. Please try again.");
      setStatus("idle");
      setTurnstileToken("");
      setTurnstileReset((value) => value + 1);
      track("lead_capture_failed", {
        source,
        code: leadError.code,
      });
    }
  }

  if (status === "success") {
    if (testMode) {
      return (
        <div className="rounded-3xl border border-emerald-400/25 bg-emerald-500/5 p-7 sm:p-9">
          <div role="status">
            <h3 className="text-2xl font-extrabold text-white">Test confirmation sent</h3>
            <p className="mt-2 text-sm text-zinc-300">Check {testRecipient} for the requested date and player count.</p>
          </div>
          <button type="button" onClick={() => { setSubmissionId(createSubmissionId()); setStatus("idle"); }} className="mt-5 rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">
            Send another test
          </button>
        </div>
      );
    }
    return (
      <div className="rounded-3xl border border-emerald-400/25 bg-emerald-500/5 p-7 sm:p-9">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
            <Check className="h-6 w-6" />
          </span>
          <div>
            <h3 className="text-2xl font-extrabold text-white">{successTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              {successBody}
            </p>
          </div>
        </div>
        <div className={starterGameShow ? "mt-7" : "mt-7 grid gap-3 sm:grid-cols-2"}>
          {!starterGameShow && (
            <CheckoutButton
              submissionId={submissionId}
              paymentKind={isFamily ? "family_deposit" : "corporate_deposit"}
              onClick={() => track("deposit_cta_clicked", { source: entryPoint })}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#D81B60] px-5 text-center text-sm font-bold text-white hover:bg-pink-600"
            >
              {depositLabel} <ArrowRight className="h-4 w-4" />
            </CheckoutButton>
          )}
          <BookingCallLink
            submissionId={submissionId}
            contact={{ name: form.name, email: form.email, company: isFamily ? "" : form.company }}
            onClick={() => track("booking_call_clicked", { source: entryPoint })}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 text-center text-sm font-bold text-white hover:bg-white/10"
          >
            <Calendar className="h-4 w-4" /> Book a 15-minute call
          </BookingCallLink>
        </div>
        {!starterGameShow && (
          <p className="mt-4 text-xs text-zinc-500">
            Deposits reserve your date and are applied to your total. See our{" "}
            <a href="/cancellation-policy" className="text-zinc-400 underline underline-offset-2 hover:text-white">cancellation &amp; refund policy</a>.
          </p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-3xl border border-white/10 bg-zinc-950/75 p-6 shadow-2xl sm:p-8">
      <div className="mb-6">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-brand-pink">{eyebrow}</p>
        <h3 className="mt-2 text-2xl font-extrabold text-white">{title}</h3>
        <p className="mt-2 text-sm text-zinc-400">{testMode ? `Send a confirmation to ${testRecipient}.` : starterGameShow ? starterGameShowSummary() : subtitle}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <input required name="name" value={form.name} onChange={update} placeholder="Your name" aria-label="Your name" className="h-12 rounded-xl border border-white/10 bg-white/5 px-4 text-white placeholder:text-zinc-500" />
        {!testMode && (
          <>
            <input required type="email" name="email" value={form.email} onChange={update} placeholder={isFamily ? "Email address" : "Work email"} aria-label={isFamily ? "Email address" : "Work email"} className="h-12 rounded-xl border border-white/10 bg-white/5 px-4 text-white placeholder:text-zinc-500" />
            <input required={!isFamily} name="company" value={form.company} onChange={update} placeholder={isFamily ? "Family / group name (optional)" : "Company"} aria-label={isFamily ? "Family or group name" : "Company"} className="h-12 rounded-xl border border-white/10 bg-white/5 px-4 text-white placeholder:text-zinc-500" />
          </>
        )}
        {starterGameShow ? (
          <input required type="number" min="1" max={STARTER_GAME_SHOW.maxPlayers} name="teamSize" value={form.teamSize} onChange={update} aria-label="Number of players" placeholder={`Players (up to ${STARTER_GAME_SHOW.maxPlayers})`} className={fieldStyle} />
        ) : (
          <select required name="teamSize" value={form.teamSize} onChange={update} aria-label={isFamily ? "Group size" : "Team size"} className={fieldStyle}>
            {isFamily ? (
              <>
                <option value="">Group size</option>
                <option value="under-10">Under 10</option><option value="10-25">10–25</option>
                <option value="25-50">25–50</option><option value="50+">50+</option>
              </>
            ) : (
              <>
                <option value="">Team size</option>
                <option value="under-15">Under 15</option><option value="15-50">15–50</option>
                <option value="50-150">50–150</option><option value="150+">150+</option>
              </>
            )}
          </select>
        )}
        {!testMode && (
          <>
            <select required name="occasion" value={form.occasion} onChange={update} aria-label="Occasion" className="h-12 rounded-xl border border-white/10 bg-zinc-900 px-4 text-white">
              {isFamily ? (
                <>
                  <option value="">What are you planning?</option>
                  <option value="birthday">Birthday</option><option value="reunion">Reunion</option>
                  <option value="holiday">Holiday gathering</option><option value="anniversary">Anniversary</option>
                  <option value="graduation">Graduation</option><option value="long-distance">Long-distance family night</option>
                  <option value="multigenerational">Multigenerational family gathering</option>
                </>
              ) : (
                <>
                  <option value="">What are you planning?</option>
                  <option value="social-hour">Team social</option><option value="holiday">Holiday event</option>
                  <option value="onboarding">Onboarding</option><option value="private-milestone">Milestone celebration</option>
                </>
              )}
            </select>
            <select name="vibe" value={form.vibe} onChange={update} aria-label="Preferred vibe (optional)" className="h-12 rounded-xl border border-white/10 bg-zinc-900 px-4 text-white">
              {isFamily ? (
                <>
                  <option value="">Preferred vibe (optional)</option>
                  <option value="high-energy">High-energy competition</option><option value="funny-casual">Funny and casual</option>
                  <option value="creative-silly">Creative and silly</option><option value="celebration">Celebration and awards</option>
                </>
              ) : (
                <>
                  <option value="">Preferred vibe (optional)</option>
                  <option value="competitive">Competitive</option><option value="social">Funny and social</option>
                  <option value="collaborative">Collaborative</option><option value="icebreaker">Easy icebreaker</option>
                </>
              )}
            </select>
            <HostLanguageField value={form.hostLanguage} onChange={update} className="sm:col-span-2" />
          </>
        )}
        {(starterGameShow || holidayQualification) && (
          <label className="text-xs font-semibold text-zinc-300">
            Preferred event date
            <input required type="date" name="preferredEventDate" value={form.preferredEventDate} onChange={update} className="mt-1 h-12 w-full rounded-xl border border-white/10 bg-zinc-900 px-4 text-white [color-scheme:dark]" />
          </label>
        )}
        {holidayQualification && (
          <>
            <label className="text-xs font-semibold text-zinc-300">
              Alternate date <span className="font-normal text-zinc-500">(optional)</span>
              <input type="date" name="alternateEventDate" min={form.preferredEventDate || undefined} value={form.alternateEventDate} onChange={update} className="mt-1 h-12 w-full rounded-xl border border-white/10 bg-zinc-900 px-4 text-white [color-scheme:dark]" />
            </label>
            <select required name="timeZone" value={form.timeZone} onChange={update} aria-label="Event time zone" className="h-12 rounded-xl border border-white/10 bg-zinc-900 px-4 text-white">
              <option value="">Event time zone</option>
              <option value="America/New_York">Eastern Time</option><option value="America/Chicago">Central Time</option>
              <option value="America/Denver">Mountain Time</option><option value="America/Los_Angeles">Pacific Time</option>
              <option value="Europe/London">UK / London</option><option value="Europe/Berlin">Central Europe</option>
              <option value="Asia/Kolkata">India</option><option value="Asia/Singapore">Singapore</option>
              <option value="Australia/Sydney">Sydney</option><option value="Other / multiple">Other / multiple time zones</option>
            </select>
            <select required name="preferredTime" value={form.preferredTime} onChange={update} aria-label="Preferred event time" className="h-12 rounded-xl border border-white/10 bg-zinc-900 px-4 text-white">
              <option value="">Preferred event time</option>
              <option value="morning">Morning</option><option value="midday">Midday</option>
              <option value="afternoon">Afternoon</option><option value="evening">Evening</option>
              <option value="flexible">Flexible</option>
            </select>
            <select required name="budgetRange" value={form.budgetRange} onChange={update} aria-label="Estimated event budget" className="h-12 rounded-xl border border-white/10 bg-zinc-900 px-4 text-white">
              <option value="">Estimated budget</option>
              {isFamily ? (
                <><option value="under-500">Under $500</option><option value="500-1000">$500–$1,000</option><option value="1000-2500">$1,000–$2,500</option><option value="2500-plus">$2,500+</option></>
              ) : (
                <><option value="under-1000">Under $1,000</option><option value="1000-2500">$1,000–$2,500</option><option value="2500-5000">$2,500–$5,000</option><option value="5000-plus">$5,000+</option></>
              )}
              <option value="not-sure">Not sure yet</option>
            </select>
            <select required name="packageInterest" value={form.packageInterest} onChange={update} aria-label="Package interest" className="h-12 rounded-xl border border-white/10 bg-zinc-900 px-4 text-white">
              <option value="">Package interest</option>
              {isFamily ? (
                <><option value="hosted-family-game-show">Hosted family game show</option><option value="custom-family-trivia">Custom family trivia</option><option value="multigenerational-games">Games for mixed ages</option><option value="help-me-choose">Help me choose</option></>
              ) : (
                <><option value="hosted-game-show">Hosted game show</option><option value="custom-year-in-review">Custom year-in-review show</option><option value="large-event-production">Large-event production</option><option value="help-me-choose">Help me choose</option></>
              )}
            </select>
            <input type="tel" name="phone" value={form.phone} onChange={update} placeholder="Phone (optional)" aria-label="Phone number (optional)" autoComplete="tel" className="h-12 rounded-xl border border-white/10 bg-white/5 px-4 text-white placeholder:text-zinc-500" />
            <select required name="decisionTimeline" value={form.decisionTimeline} onChange={update} aria-label="Decision timeline" className="h-12 rounded-xl border border-white/10 bg-zinc-900 px-4 text-white">
              <option value="">How soon are you deciding?</option>
              <option value="this-week">This week</option><option value="1-2-weeks">Within 1–2 weeks</option>
              <option value="this-month">This month</option><option value="researching">Still researching</option>
            </select>
          </>
        )}
      </div>
      {!testMode && <div className="mt-5"><TurnstileWidget onToken={handleToken} resetKey={turnstileReset} allowRetry={starterGameShow} /></div>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-400">{error}</p>}
      <button disabled={status === "submitting" || (!testMode && !turnstileToken)} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#D81B60] px-5 text-sm font-bold text-white hover:bg-pink-600 disabled:cursor-not-allowed disabled:opacity-40">
        {status === "submitting" ? <><Loader2 className="h-4 w-4 animate-spin" /> {testMode ? "Sending test…" : "Saving securely…"}</> : <>{submitLabel} <ArrowRight className="h-4 w-4" /></>}
      </button>
      {starterGameShow && !testMode && (
        <p className="mt-2 text-center text-sm text-zinc-300">
          Trouble with the form? Email{" "}
          <a href="mailto:hello@teamtastic.events?subject=Game%20Show%20date%20request" className="inline-flex min-h-11 items-center font-semibold text-purple-200 underline underline-offset-4 hover:text-white">
            hello@teamtastic.events
          </a>
        </p>
      )}
      {!testMode && (
        <p className="mt-3 text-center text-xs text-zinc-500">
          No obligation. We’ll reply within one business day. By submitting you agree to our{" "}
          <a href="/privacy" className="text-zinc-400 underline underline-offset-2 hover:text-white">privacy policy</a>{" "}
          and{" "}
          <a href="/terms" className="text-zinc-400 underline underline-offset-2 hover:text-white">terms</a>. We may
          email you about your inquiry and occasionally share event ideas — you can opt out anytime.
        </p>
      )}
    </form>
  );
}
