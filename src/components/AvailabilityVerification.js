"use client";

import TurnstileWidget from "@/components/TurnstileWidget";

export default function AvailabilityVerification({ access, grantAccess, retry }) {
  if (access.status === "ready") return null;
  return <div className="mb-4 space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
    <p className="text-sm text-zinc-300">{access.status === "checking" ? "Checking availability access…"
      : access.status === "verifying" ? "Verifying access…" : "Complete a quick check to view live availability."}</p>
    {access.error && <p role="alert" className="text-sm text-amber-200">{access.error}</p>}
    {access.status === "challenge" && <TurnstileWidget onToken={grantAccess} />}
    {(access.status === "challenge" || access.status === "error") && <button type="button" onClick={retry} className="min-h-11 text-sm font-bold text-purple-300 hover:text-purple-200">Retry verification</button>}
  </div>;
}
