"use client";

import { useEffect, useId, useRef, useState } from "react";

const SCRIPT_ID = "cloudflare-turnstile-script";

export default function TurnstileWidget({ onToken, resetKey = 0, allowRetry = false }) {
  const reactId = useId().replaceAll(":", "");
  const containerRef = useRef(null);
  const widgetId = useRef(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const [status, setStatus] = useState(() => siteKey
    ? "loading"
    : process.env.NODE_ENV === "production" ? "misconfigured" : "ready");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!siteKey) {
      queueMicrotask(() => onToken(process.env.NODE_ENV !== "production" ? "development-bypass" : ""));
      return;
    }

    let cancelled = false;
    const report = (nextStatus, token = "") => {
      if (cancelled) return;
      setStatus(nextStatus);
      onToken(token);
    };
    const render = () => {
      if (cancelled || !containerRef.current || !window.turnstile || widgetId.current) return;
      widgetId.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: "dark",
        size: "flexible",
        callback: (token) => report("ready", token),
        "expired-callback": () => report("expired"),
        "error-callback": () => report("error"),
        ...(allowRetry && { "timeout-callback": () => report("expired") }),
      });
    };

    let detachScriptListeners;
    if (window.turnstile) render();
    else {
      const existingScript = /** @type {HTMLScriptElement | null} */ (document.getElementById(SCRIPT_ID));
      const script = existingScript || document.createElement("script");
      const loadFailed = () => report("error");
      script.addEventListener("load", render, { once: true });
      script.addEventListener("error", loadFailed, { once: true });
      detachScriptListeners = () => {
        script.removeEventListener("load", render);
        script.removeEventListener("error", loadFailed);
      };
      if (!existingScript) {
        script.id = SCRIPT_ID;
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.addEventListener("error", () => script.remove(), { once: true });
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      detachScriptListeners?.();
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, onToken, resetKey, retryCount, allowRetry]);

  return (
    <div className="space-y-2" aria-live="polite">
      <div id={`turnstile-${reactId}`} ref={containerRef} />
      {status === "loading" && siteKey && <p className="text-xs text-zinc-500">Loading secure verification…</p>}
      {status === "expired" && <p className="text-xs text-amber-400">{allowRetry ? "Verification expired." : "Verification expired. Please verify again."}</p>}
      {status === "error" && <p className="text-xs text-rose-400">{allowRetry ? "Verification couldn’t complete." : "Verification could not load. Please refresh and retry."}</p>}
      {allowRetry && (status === "expired" || status === "error") && (
        <button
          type="button"
          onClick={() => {
            onToken("");
            setStatus("loading");
            setRetryCount((count) => count + 1);
          }}
          className="inline-flex min-h-11 items-center rounded-lg border border-white/20 px-3 text-sm font-semibold text-purple-200 hover:border-purple-300/60 hover:text-white"
        >
          Retry verification
        </button>
      )}
      {status === "misconfigured" && <p className="text-xs text-rose-400">Secure verification is temporarily unavailable.</p>}
    </div>
  );
}
