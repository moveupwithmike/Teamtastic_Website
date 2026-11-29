import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { screen } from "@testing-library/dom";
import Footer from "./Footer";
const m = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => m.pathname }));
beforeEach(() => { m.pathname = "/"; });

it("adds the founder page without losing the published comparison link", () => {
  document.body.innerHTML = renderToStaticMarkup(<Footer />);
  expect(screen.getByRole("link", { name: /Meet Michael/ })).toHaveAttribute("href", "/about");
  expect(screen.getByRole("link", { name: /Compare: Teamtastic vs Hooray Teams/ })).toHaveAttribute("href", "/vs/hooray-teams");
});

it("uses the real About route in the focused landing-page footer", () => {
  m.pathname = "/team-experiences"; document.body.innerHTML = renderToStaticMarkup(<Footer />);
  expect(screen.getByRole("link", { name: "About Michael" })).toHaveAttribute("href", "/about");
});
