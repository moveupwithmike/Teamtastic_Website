"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./preview.module.css";

const reasons = {
  identity: "Verify the organizer and check for overlap with previously hosted contacts.",
  permission: "Current permission to recontact this person for this purpose is unverified.",
  history: "Review both sides of the latest conversation and any requested wait.",
  mailbox: "Mailbox history is out of date or could not be verified.",
  competing: "An existing draft or proposal needs review first.",
  changed: "This review changed or expired. Refresh the page before checking again.",
  unavailable: "The evidence check is unavailable. No preview was prepared.",
};

export default function Preview({ token }) {
  const [result, setResult] = useState(null);
  const active = useRef(null);
  const panel = useRef(null);
  useEffect(() => {
    const details = panel.current?.closest("details");
    function clear() {
      active.current?.abort();
      setResult(null);
    }
    const onToggle = () => { if (!details.open) clear(); };
    details?.addEventListener("toggle", onToggle);
    window.addEventListener("pagehide", clear);
    return () => {
      active.current?.abort();
      details?.removeEventListener("toggle", onToggle);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  useEffect(() => {
    if (!result?.body) return;
    const timeout = setTimeout(() => setResult(null), 120000);
    return () => clearTimeout(timeout);
  }, [result]);

  async function check() {
    if (result) {
      active.current?.abort();
      setResult(null);
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setResult({ loading: true });
    try {
      const response = await fetch("/api/office/retention-preview", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(token),
        cache: "no-store", credentials: "same-origin", signal: controller.signal,
      });
      const data = response.ok && await response.json();
      if (controller.signal.aborted) return;
      if (!data || (!data.hold && !data.body)) throw Error();
      setResult(data);
    } catch {
      if (!controller.signal.aborted) setResult({ hold: "unavailable" });
    }
  }

  return (
    <div className={styles.preview + " ph-no-capture ph-mask"} ref={panel}>
      <button type="button" aria-expanded={Boolean(result)} onClick={check}>
        {result ? "Close preview" : "Preview draft"}
      </button>
      <span>Private review only · Nothing saved or sent</span>
      <div role="status">
        {result?.loading && "Checking permission and recent activity…"}
        {result?.hold && <p>{reasons[result.hold] || reasons.unavailable}</p>}
        {result?.body && !result.hold && <article>
          <small>{result.basis}</small>
          <p>{result.why}</p>
          <h5>{result.subject}</h5>
          <div className={styles.copy}>{result.body}</div>
        </article>}
      </div>
    </div>
  );
}
