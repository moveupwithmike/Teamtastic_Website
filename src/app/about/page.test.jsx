import { beforeEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { screen } from "@testing-library/dom";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { hostedStartingPriceCopy } from "@/lib/pricing";
import AboutPage, { metadata } from "./page";
import sitemap from "../sitemap";

beforeEach(() => { document.body.innerHTML = renderToStaticMarkup(<AboutPage />); });

describe("Michael's public profile", () => {
  it("offers a quote request with explicit host availability instead of a blanket hosting promise", () => {
    expect(screen.getByRole("link", { name: "Request a Hosted Event Quote" })).toHaveAttribute("href", "/#quiz");
    expect(screen.getByRole("link", { name: "Get a Custom Quote" })).toHaveAttribute("href", "/#quiz");
    expect(document.body.textContent).toContain("confirm availability with your quote");
    expect(document.body.textContent).toContain("The free Arcade tier is self-hosted");
    expect(document.body.textContent).not.toContain("every Teamtastic event personally");
    expect(metadata.description).not.toContain("every event");
  });

  it("uses an unchanged, attributed excerpt from the existing testimonial", () => {
    expect(screen.getByRole("blockquote").textContent).toBe("The energy was AMAZING! Everyone was engaged and involved. After the event, everyone talked about the event and asked me to schedule another session.");
    expect(document.querySelector("figcaption")).toHaveTextContent("Leah McCord");
    expect(document.querySelector("figcaption")).toHaveTextContent("excerpt");
  });

  it("keeps pricing consistent and uses an available portrait with meaningful alt text", () => {
    expect(document.body.textContent).toContain(hostedStartingPriceCopy());
    expect(screen.getByRole("img", { name: "Michael, founder and Master Emcee at Teamtastic" })).toBeInTheDocument();
    expect(existsSync(resolve(process.cwd(), "public/michael-host-emcee.png"))).toBe(true);
  });

  it("sets page-specific share information and adds one canonical sitemap entry", () => {
    expect(metadata.alternates.canonical).toBe("https://www.teamtastic.events/about");
    expect(metadata.openGraph.url).toBe(metadata.alternates.canonical);
    expect(metadata.twitter.title).toContain("Meet Michael");
    expect(metadata.openGraph.images[0].url).toBe("/teamtastic-og.png");
    const entries = sitemap();
    expect(entries.filter(row => row.url === metadata.alternates.canonical)).toHaveLength(1);
    expect(entries.filter(row => row.url.endsWith("/vs/hooray-teams"))).toHaveLength(1);
  });

  it("opens the preserved personal LinkedIn link safely", () => {
    const link = screen.getByRole("link", { name: "Connect on LinkedIn" });
    expect(link).toHaveAttribute("href", "https://www.linkedin.com/in/moveupwithmike");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
