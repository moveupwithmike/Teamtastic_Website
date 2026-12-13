import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { screen, within } from "@testing-library/dom";
import { HOSTED_PRICING, STARTER_GAME_SHOW, hostedStartingPriceCopy, starterGameShowSummary } from "@/lib/pricing";
import Home from "./page";

vi.mock("@/components/Hero", () => ({ default: () => null }));
vi.mock("@/components/GameQuiz", () => ({ default: () => null }));
vi.mock("@/components/SoloDemo", () => ({ default: () => null }));
vi.mock("@/components/Pricing", () => ({ default: () => null }));
beforeEach(() => { document.body.innerHTML = renderToStaticMarkup(<Home />); });

describe("homepage FAQ content and structured data", () => {
  it("shows the same questions and answers in the visible accordion and FAQ schema", () => {
    const faq = screen.getByRole("region", { name: "Frequently Asked Questions" });
    const data = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
    const schema = data.find(item => item["@type"] === "FAQPage");
    const details = faq.querySelectorAll("details");
    expect(details).toHaveLength(6);
    expect(schema.mainEntity).toHaveLength(details.length);
    for (const [index, item] of Array.from(details).entries()) {
      expect(item.querySelector("summary").firstChild.textContent.trim()).toBe(schema.mainEntity[index].name);
      expect(item.querySelector("p").textContent).toBe(schema.mainEntity[index].acceptedAnswer.text);
      expect(item.querySelector("summary span")).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("uses the central hosted price for both customer answers and the offer schema", () => {
    const faq = document.getElementById("faq");
    expect(faq.textContent).toContain(hostedStartingPriceCopy());
    const data = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
    expect(faq.textContent).toContain(`$${STARTER_GAME_SHOW.price} per group`);
    expect(data.find(item => item["@type"] === "Service").offers).toMatchObject([
      { price: String(STARTER_GAME_SHOW.price), description: starterGameShowSummary() },
      { price: String(HOSTED_PRICING.corePerPerson), description: hostedStartingPriceCopy() },
    ]);
  });

  it("asks for capacity confirmation and distinguishes self-hosted games from requested professional hosting", () => {
    const faq = screen.getByRole("region", { name: "Frequently Asked Questions" });
    expect(faq).toHaveTextContent("confirm a suitable event format and capacity");
    expect(faq).toHaveTextContent("with you running the session");
    expect(faq).toHaveTextContent("Your quote confirms the package, price and availability");
    expect(faq).not.toHaveTextContent("300 or more");
    expect(faq).not.toHaveTextContent("no credit card required");
    expect(within(faq).getByRole("heading", { name: "Frequently Asked Questions" })).toHaveAttribute("id", "home-faq-title");
  });
});
