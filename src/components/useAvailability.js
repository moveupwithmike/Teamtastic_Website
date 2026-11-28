"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const ACCESS_MESSAGES = {
  rate_limited: "Too many verification attempts. Please wait 10 minutes before trying again.",
  bot_verification_failed: "Verification did not succeed. Please retry when you’re ready.",
};

export default function useAvailability({ date, bookingType, visitorTimezone }) {
  const [access, setAccess] = useState({ status: "checking", error: "" });
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const pendingGrant = useRef(false);
  const key = `${date}:${bookingType}:${visitorTimezone}`;
  const [result, setResult] = useState({ key: "", loading: true, slots: [], error: "" });

  useEffect(() => {
    const current = ++generation.current;
    const controller = new AbortController();
    pendingGrant.current = false;
    fetch("/api/bookings/availability-access", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (generation.current !== current) return;
        if (response.ok && body.success) setAccess({ status: "ready", error: "" });
        else if (response.status === 403) setAccess({ status: "challenge", error: "" });
        else setAccess({ status: "error", error: "Could not check verification. Please retry when you’re ready." });
      })
      .catch(error => {
        if (error.name !== "AbortError" && generation.current === current) setAccess({ status: "error", error: "Could not check verification. Please retry when you’re ready." });
      });
    return () => { controller.abort(); generation.current = current + 1; };
  }, [attempt]);

  const grantAccess = useCallback(async token => {
    if (!token || pendingGrant.current) return;
    pendingGrant.current = true;
    const current = generation.current;
    setAccess({ status: "verifying", error: "" });
    try {
      const response = await fetch("/api/bookings/availability-access", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turnstileToken: token }),
      });
      const body = await response.json();
      if (generation.current !== current) return;
      if (response.ok && body.success) setAccess({ status: "ready", error: "" });
      else setAccess({ status: "error", error: ACCESS_MESSAGES[body.reason] || "Verification is temporarily unavailable. Please retry when you’re ready." });
    } catch {
      if (generation.current === current) setAccess({ status: "error", error: "Verification is temporarily unavailable. Please retry when you’re ready." });
    } finally {
      if (generation.current === current) pendingGrant.current = false;
    }
  }, []);

  useEffect(() => {
    if (!date || access.status !== "ready") return undefined;
    let active = true;
    const controller = new AbortController();
    fetch(`/api/bookings/availability?${new URLSearchParams({ date, type: bookingType, timezone: visitorTimezone })}`, {
      cache: "no-store", signal: controller.signal,
    }).then(async response => {
      const body = await response.json();
      if (!active) return;
      if (response.status === 403 && body.reason === "bot_verification_required") {
        setResult({ key: "", loading: true, slots: [], error: "" });
        setAccess({ status: "challenge", error: "Your availability verification expired. Please verify again." });
        return;
      }
      if (!response.ok || !body.available) {
        setResult({ key, loading: false, slots: [], error: body.reason === "rate_limited"
          ? "You’ve checked many dates. Please wait a few minutes before trying again."
          : "Live availability is temporarily unavailable. Please try another date or retry." });
        return;
      }
      setResult({ key, loading: false, slots: body.slots || [], error: "" });
    }).catch(error => {
      if (active && error.name !== "AbortError") setResult({ key, loading: false, slots: [], error: "Live availability is temporarily unavailable. Please try another date or retry." });
    });
    return () => { active = false; controller.abort(); };
  }, [date, bookingType, visitorTimezone, key, access.status, attempt]);

  const retry = useCallback(() => {
    setAccess({ status: "checking", error: "" });
    setResult({ key: "", loading: true, slots: [], error: "" });
    setAttempt(value => value + 1);
  }, []);

  // A previous date's slots must disappear immediately, before its fetch resolves.
  return { access, grantAccess, retry, result: result.key === key ? result : { loading: true, slots: [], error: "" } };
}
