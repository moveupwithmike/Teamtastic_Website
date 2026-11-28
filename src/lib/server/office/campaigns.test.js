// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ASSET_FIELDS, ASSET_LINKS, campaignLink, draftCampaignAssets, publicSignalUrl, validateCampaignAssets } from "./campaigns";

vi.mock("server-only", () => ({}));

const assets = Object.fromEntries(Object.keys(ASSET_FIELDS).map((key) => [key, `Edited copy for ${key}`]));

describe("Eddy campaign drafts", () => {
  it("passes the offer and source evidence as data and accepts only the structured assets", async () => {
    const fetchImpl = vi.fn(/** @type {typeof fetch} */ (async () => Response.json({
      content: [{ type: "tool_use", name: "campaign_assets", input: { ...assets, send_email: true } }],
    })));
    const offer = "Host a team kickoff with a live emcee.";
    const signal = { title: "Planning a virtual kickoff", excerpt: "We need an activity for a remote group." };
    expect(await draftCampaignAssets({ offer, signal, voice: {}, credential: "test", fetchImpl })).toEqual(assets);
    const body = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body));
    expect(JSON.parse(body.messages[0].content)).toMatchObject({ offer, signal });
    expect(body.tool_choice).toEqual({ type: "tool", name: "campaign_assets" });
  });

  it("rejects incomplete drafts and links supplied by the model or editor", () => {
    expect(() => validateCampaignAssets({ ...assets, email_body: " " })).toThrow("invalid_assets");
    expect(() => validateCampaignAssets({ ...assets, ad_a: "See https://example.org" })).toThrow("invalid_assets");
    expect(() => validateCampaignAssets({ ...assets, video_hook: "a".repeat(100) })).toThrow("invalid_assets");
  });

  it("keeps each asset attributable to its own content key on the same offer page", () => {
    const id = "12345678-1234-1234-1234-123456789012";
    const campaign = { id, landing_path: "/virtual-team-building" };
    const keys = Object.keys(ASSET_LINKS);
    const links = keys.map((key) => new URL(campaignLink(campaign, key)));
    expect(links.map((url) => url.searchParams.get("utm_content"))).toEqual(keys);
    for (const url of links) {
      expect(url.origin + url.pathname).toBe("https://www.teamtastic.events/virtual-team-building");
      expect(url.searchParams.get("utm_campaign")).toBe(`eddie_${id}`);
    }
    expect(publicSignalUrl("javascript:alert(1)")).toBeNull();
  });
});
