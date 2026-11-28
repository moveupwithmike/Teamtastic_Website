import React, { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FamilyTriviaStarter from "./FamilyTriviaStarter";

const captureLead = vi.fn();
let nextId = 0;
vi.mock("@/lib/lead-client", () => ({ captureLead: (...args) => captureLead(...args), createSubmissionId: () => `submission-${++nextId}` }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/TurnstileWidget", () => ({ default: function Verification({ onToken, resetKey }) {
  useEffect(() => onToken(`verified-${resetKey}`), [onToken, resetKey]);
  return null;
} }));
let root, container;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  nextId = 0;
  captureLead.mockReset().mockResolvedValue({ success: true });
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<FamilyTriviaStarter />));
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

async function preview() {
  const form = container.querySelector("form");
  for (const [name, value] of Object.entries({ occasion: "birthday", ageRange: "children and adults", playerCount: "10-25", interests: "Music and cooking", memory: "Our private picnic memory", preferredEventDate: "2026-12-17" })) form.elements.namedItem(name).value = value;
  await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
}
function unlockForm() {
  const form = container.querySelectorAll("form")[1];
  form.elements.namedItem("name").value = "Family Organizer";
  form.elements.namedItem("email").value = "family@example.invalid";
  return form;
}
async function submit(form) { await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))); }

it("saves native/autofilled family details and date while keeping private memory in the browser", async () => {
  await preview();
  expect(captureLead).not.toHaveBeenCalled();
  expect(container.querySelectorAll("ol li")).toHaveLength(3);
  await submit(unlockForm());
  expect(captureLead).toHaveBeenCalledWith(expect.objectContaining({ source: "family_trivia_starter", name: "Family Organizer", email: "family@example.invalid", occasion: "birthday", teamSize: "10-25", preferredEventDate: "2026-12-17", context: expect.objectContaining({ age_range: "children and adults", interests_provided: true, memory_provided: true, private_memory_stored: false }) }));
  expect(JSON.stringify(captureLead.mock.calls[0][0])).not.toContain("Our private picnic memory");
  expect(container.querySelectorAll("ol li")).toHaveLength(12);
});

it("does not unlock on a save failure and keeps the same submission ID for a retry", async () => {
  captureLead.mockRejectedValueOnce(new Error("Save unavailable"));
  await preview();
  await submit(unlockForm());
  expect(container.querySelector('[role="alert"]').textContent).toContain("Save unavailable");
  expect(container.querySelectorAll("ol li")).toHaveLength(3);
  await submit(unlockForm());
  expect(captureLead.mock.calls[1][0].submissionId).toBe(captureLead.mock.calls[0][0].submissionId);
  expect(container.querySelectorAll("ol li")).toHaveLength(12);
});

it("starts a new enquiry ID after a successful starter is replaced by a new preview", async () => {
  await preview(); await submit(unlockForm());
  const firstId = captureLead.mock.calls[0][0].submissionId;
  await preview();
  const form = unlockForm(); form.elements.namedItem("email").value = "second-family@example.invalid";
  await submit(form);
  expect(captureLead.mock.calls[1][0].submissionId).not.toBe(firstId);
  expect(captureLead.mock.calls[1][0].email).toBe("second-family@example.invalid");
});

it("locks preview editing while an enquiry save is pending", async () => {
  let finish;
  captureLead.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await preview(); await submit(unlockForm());
  expect(container.querySelector('[name="occasion"]').matches(":disabled")).toBe(true);
  await act(async () => finish({ success: true }));
  expect(container.querySelector('[name="occasion"]').matches(":disabled")).toBe(false);
});
