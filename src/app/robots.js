import { EVENTS_ORIGIN } from "@/lib/events-seo";

export default function robots() {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${EVENTS_ORIGIN}/sitemap.xml`,
  };
}
