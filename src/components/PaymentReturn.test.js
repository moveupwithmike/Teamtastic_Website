import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaymentReturn from "./PaymentReturn";
let container, root;
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const mount = async (props) => act(async () => root.render(<PaymentReturn {...props} />));
const response = (status) => ({ ok: true, json: async () => ({ status, sandbox: true, amount: 20000, currency: "usd" }) });
describe("client payment return", () => {
  it("does not claim success without a session reference", async () => { const fetch = vi.fn(); vi.stubGlobal("fetch", fetch); await mount({sessionId:""}); expect(container.querySelector("h1").textContent).toBe("We need your payment reference"); expect(fetch).not.toHaveBeenCalled(); });
  it("explains cancellation without claiming a submitted payment was reversed", async () => { await mount({sessionId:"",cancelled:true}); expect(container.textContent).toContain("Closing checkout does not reverse a payment"); });
  it("shows pending and warns against another payment", async () => { vi.stubGlobal("fetch", vi.fn(async () => response("pending"))); await mount({sessionId:"cs_test_pending"}); expect(container.querySelector("h1").textContent).toBe("Your payment is processing"); expect(container.textContent).toContain("Please do not pay again"); });
  it("recovers from an unavailable status with a read-only retry", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response("paid")); vi.stubGlobal("fetch", fetch);
    await mount({sessionId:"cs_test_paid"}); expect(container.querySelector("h1").textContent).toBe("We could not verify your payment yet");
    await act(async () => [...container.querySelectorAll("button")].find(b=>b.textContent==="Check status again").click());
    expect(container.querySelector("h1").textContent).toBe("Payment received"); expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls.every(([,options]) => !options.method || options.method === "GET")).toBe(true); expect(container.textContent).toContain("Sandbox test");
  });
  it.each([["action_required","Your payment needs one more step"],["failed","Your payment was not completed"],["expired","This checkout has expired"],["refunded","Payment refunded"],["partially_refunded","Payment partly refunded"]])("renders %s distinctly", async (status,title) => { vi.stubGlobal("fetch", vi.fn(async () => response(status))); await mount({sessionId:"cs_test_fixture"}); expect(container.querySelector("h1").textContent).toBe(title); });
});
