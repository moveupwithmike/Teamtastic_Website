import { beforeEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { screen, within } from "@testing-library/dom";
import ComparisonPage from "./page";

beforeEach(() => { document.body.innerHTML = renderToStaticMarkup(<ComparisonPage />); });

describe("sourced provider comparison", () => {
  it("credits both providers with published prices and online quote requests", () => {
    for (const feature of ["Starting prices published", "Online quote request"]) {
      const row = screen.getByRole("row", { name: `${feature} Yes Yes` });
      expect(within(row).getAllByRole("cell").map(cell => cell.textContent)).toEqual(["Yes", "Yes"]);
    }
    expect(document.body.textContent).toContain("$249 for 1–20 attendees");
    expect(document.body.textContent).toContain("Per-person options start at $25");
    expect(document.body.textContent).toContain("instant online quote");
  });

  it("does not turn unknown provider details into negative claims", () => {
    for (const feature of ["Free self-service tier advertised"]) {
      const row = screen.getByRole("row", { name: `${feature} Yes Check with provider` });
      expect(within(row).getAllByRole("cell")[1]).toHaveTextContent("Check with provider");
    }
    expect(document.body.textContent).not.toContain("no free preview");
    expect(document.body.textContent).not.toContain("24-hour wait");
    expect(document.body.textContent).not.toContain("Same named host every time");
    expect(document.body.textContent).not.toContain("Scales past 200");
  });

  it("provides readable cell labels and hides decorative icons from assistive technology", () => {
    for (const cell of screen.getAllByRole("cell")) {
      expect(cell.textContent?.trim()).toMatch(/^(Yes|No|Check with provider)$/);
      for (const icon of cell.querySelectorAll("svg")) expect(icon).toHaveAttribute("aria-hidden", "true");
    }
    expect(screen.getAllByRole("columnheader")).toHaveLength(3);
    expect(screen.getAllByRole("rowheader")).toHaveLength(4);
  });

  it("dates the evidence and links to the provider source and Teamtastic pricing", () => {
    expect(document.body.textContent).toContain("Sources checked November 28, 2026");
    expect(screen.getByRole("link", { name: "Hooray Teams pricing" })).toHaveAttribute("href", "https://www.hoorayteams.com/pricing/");
    expect(screen.getByRole("link", { name: "Teamtastic pricing" })).toHaveAttribute("href", "/pricing");
    expect(document.body.textContent).toContain("A quote request does not reserve a date");
  });

  it("uses the existing public information page without requiring unpublished biography edits", () => {
    expect(screen.getByRole("link", { name: "Learn about Teamtastic" })).toHaveAttribute("href", "/why-teamtastic");
    expect(document.querySelector('a[href="/about"]')).toBeNull();
  });
});
