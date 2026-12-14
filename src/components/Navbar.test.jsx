import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/dom";
import Navbar from "./Navbar";

const m = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => m.pathname }));
vi.mock("next/link", () => ({ default: ({ href, children, onClick, ...props }) => <a href={href} {...props} onClick={event => { event.preventDefault(); onClick?.(event); }}>{children}</a> }));
let root, container;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  m.pathname = "/";
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); globalThis.IS_REACT_ACT_ENVIRONMENT = false; });
async function render(path = "/") { m.pathname = path; await act(async () => root.render(<Navbar />)); }
async function click(element) { await act(async () => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); }

describe("public Website navigation", () => {
  it("connects the menu control to an existing drawer and announces its state", async () => {
    await render();
    const button = screen.getByRole("button", { name: "Toggle Menu" });
    const drawer = document.getElementById(button.getAttribute("aria-controls"));
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(drawer).toHaveAttribute("hidden");
    await click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(drawer).not.toHaveAttribute("hidden");
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  });

  it("opens About Michael and closes the drawer on selection", async () => {
    await render(); await click(screen.getByRole("button", { name: "Toggle Menu" }));
    const about = within(screen.getByRole("navigation", { name: "Mobile navigation" })).getByRole("link", { name: "About Michael" });
    expect(about).toHaveAttribute("href", "/about");
    await click(about);
    expect(screen.getByRole("button", { name: "Toggle Menu" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
  });

  it("closes with Escape and restores keyboard focus to the menu control", async () => {
    await render(); const button = screen.getByRole("button", { name: "Toggle Menu" }); await click(button);
    const about = within(screen.getByRole("navigation", { name: "Mobile navigation" })).getByRole("link", { name: "About Michael" });
    about.focus();
    await act(async () => about.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("identifies About as the current page in both navigation variants", async () => {
    await render("/about"); await click(screen.getByRole("button", { name: "Toggle Menu" }));
    for (const link of screen.getAllByRole("link", { name: "About Michael" })) expect(link).toHaveAttribute("aria-current", "page");
  });

  it("links directly to the Game Show and keeps the wizard available in the mobile menu", async () => {
    await render();
    expect(screen.getByRole("link", { name: "Game Show · $249" })).toHaveAttribute("href", "/game-show");
    expect(screen.getByRole("link", { name: "Help me choose" })).toHaveAttribute("href", "/#quiz");

    const button = screen.getByRole("button", { name: "Toggle Menu" });
    await click(button);
    const drawer = document.getElementById(button.getAttribute("aria-controls"));
    const wizard = within(drawer).getByRole("link", { name: "Help me choose" });
    expect(wizard).toHaveAttribute("href", "/#quiz");
    await click(wizard);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("shows the wizard on the Game Show page without a link back to the same page", async () => {
    await render("/game-show");
    expect(screen.getByRole("link", { name: "Help me choose" })).toHaveAttribute("href", "/#quiz");
    expect(screen.queryByRole("link", { name: "Game Show · $249" })).toBeNull();
  });

  it("preserves the booking-page CTA protection and focused experiences layout", async () => {
    await render("/book"); await click(screen.getByRole("button", { name: "Toggle Menu" }));
    expect(screen.queryByRole("link", { name: "Game Show · $249" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Help me choose" })).toBeNull();
    await render("/team-experiences");
    expect(screen.queryByRole("button", { name: "Toggle Menu" })).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("link", { name: "BOOK YOUR EVENT" })).toHaveAttribute("href", "/#quiz");
  });

  it("retains the family-page sections and conversation action", async () => {
    await render("/virtual-family-game-night");
    const open = vi.fn(); window.addEventListener("open-family-concierge", open);
    try {
      await click(screen.getByRole("button", { name: /Plan your event/ }));
      expect(open).toHaveBeenCalledOnce();
      await click(screen.getByRole("button", { name: "Toggle Menu" }));
      expect(within(screen.getByRole("navigation", { name: "Mobile navigation" })).getByRole("link", { name: "FAQ" })).toHaveAttribute("href", "#faq");
    } finally { window.removeEventListener("open-family-concierge", open); }
  });
});
