import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TurnstileWidget from "./TurnstileWidget";

let container, root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.getElementById("cloudflare-turnstile-script")?.remove();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("reloads a failed verification script and replaces an expired widget", () => {
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "test-site-key");
  const onToken = vi.fn();
  act(() => root.render(<TurnstileWidget onToken={onToken} allowRetry />));

  const script = () => document.getElementById("cloudflare-turnstile-script");
  const retry = () => container.querySelector("button");
  const failedScript = script();
  act(() => failedScript.dispatchEvent(new Event("error")));
  expect(script()).toBeNull();
  expect(onToken).toHaveBeenLastCalledWith("");

  expect(retry()).toHaveAccessibleName("Retry verification");
  act(() => retry().click());
  expect(script()).toBeInTheDocument();
  expect(script()).not.toBe(failedScript);

  const turnstile = { render: vi.fn((_element, _options) => "widget"), remove: vi.fn() };
  vi.stubGlobal("turnstile", turnstile);
  act(() => script().dispatchEvent(new Event("load")));
  const first = turnstile.render.mock.calls[0][1];
  act(() => first.callback("first-token"));
  act(() => first["expired-callback"]());
  expect(onToken).toHaveBeenLastCalledWith("");

  act(() => retry().click());
  expect(turnstile.remove).toHaveBeenCalledWith("widget");
  act(() => first.callback("stale-token"));
  expect(onToken).toHaveBeenLastCalledWith("");

  const second = turnstile.render.mock.calls[1][1];
  act(() => second.callback("new-token"));
  expect(onToken).toHaveBeenLastCalledWith("new-token");
  expect(retry()).toBeNull();
});
