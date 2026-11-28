import { eventSignal } from "../functions/_shared/event-signals.ts";
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
Deno.test("event evidence requires a company headline match and never assumes purchasing intent", () => {
  assert(eventSignal("Acme announces its holiday party", "Acme")?.event_type === "holiday", "holiday category");
  assert(eventSignal("Acme seeks team building ideas", "Acme")?.intent_kind === "company_activity", "public news still needs review");
  assert(!eventSignal("Other company announces offsite", "Acme"), "wrong company");
  assert(!eventSignal("Acmeology announces offsite", "Acme"), "partial company name");
  assert(!eventSignal("Acme announces earnings", "Acme"), "unrelated news");
  assert(eventSignal("Acme launches intern program", "Acme")?.event_type === "onboarding", "onboarding category");
});
