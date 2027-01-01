import { afterEach, expect, it, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/dom";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import Preview from "./preview";

let root;
afterEach(() => {
  root?.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function show() {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  flushSync(() => root.render(<details open><summary>Review</summary><Preview token="opaque" /></details>));
  return request;
}

it("fetches only after a click, clears on close and rechecks on reopening", async () => {
  const request = show();
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(Response.json({ subject: "Ideas", body: "Hi Avery", why: "Window open" }));
  fireEvent.click(screen.getByText("Preview draft"));
  expect(await screen.findByText("Hi Avery")).toBeVisible();
  expect(request).toHaveBeenCalledWith("/api/office/retention-preview", expect.objectContaining({
    cache: "no-store", body: JSON.stringify("opaque"), method: "POST",
  }));
  expect(document.querySelector("textarea,form,input,[contenteditable],a")).toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  flushSync(() => fireEvent.click(screen.getByText("Close preview")));
  expect(screen.queryByText("Hi Avery")).toBeNull();
  request.mockResolvedValueOnce(Response.json({ hold: "permission" }));
  fireEvent.click(screen.getByText("Preview draft"));
  expect(await screen.findByText(/Current permission/)).toBeVisible();
  expect(screen.queryByText("Hi Avery")).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

it("keeps errors private and never presents them as a valid preview", async () => {
  const request = show();
  request.mockRejectedValueOnce(Error("private error"));
  fireEvent.click(screen.getByText("Preview draft"));
  expect(await screen.findByText(/No preview was prepared/)).toBeVisible();
  expect(document.body).not.toHaveTextContent("private error");
});
