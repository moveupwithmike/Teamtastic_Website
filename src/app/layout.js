import { Outfit, Caveat } from "next/font/google";
// @ts-ignore - CSS side-effect import; plain tsc can't type relative CSS imports, Next's own build-time checker already understands them.
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Toaster } from "sonner";
import ConsentBanner from "@/components/ConsentBanner";
import AdPixels from "@/components/AdPixels";
import FunnelIntentTracker from "@/components/FunnelIntentTracker";
import { EVENTS_OPEN_GRAPH, EVENTS_ORIGIN, EVENTS_SOCIAL_IMAGE } from "@/lib/events-seo";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
});

const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  weight: ["400", "700"],
});

export const metadata = {
  title: "Teamtastic Events",
  description: "Live virtual game shows and team building for remote and hybrid teams.",
  metadataBase: new URL(EVENTS_ORIGIN),
  openGraph: EVENTS_OPEN_GRAPH,
  twitter: {
    card: "summary_large_image",
    images: [EVENTS_SOCIAL_IMAGE.url],
  },
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${caveat.variable} h-full antialiased dark`}
      style={{ colorScheme: "dark" }}
    >
      <body className="min-h-full flex flex-col bg-zinc-950 text-zinc-100 font-sans selection:bg-purple-500 selection:text-white">
        <ConsentBanner />
        <AdPixels />
        <FunnelIntentTracker />
        <Toaster richColors position="bottom-right" theme="dark" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Organization",
              "@id": `${EVENTS_ORIGIN}/#organization`,
              name: "Teamtastic",
              url: EVENTS_ORIGIN,
              logo: `${EVENTS_ORIGIN}${EVENTS_SOCIAL_IMAGE.url}`,
              knowsAbout: ["virtual team building", "remote team building", "online games", "corporate game shows", "virtual holiday parties"],
            }).replace(/</g, "\\u003c"),
          }}
        />
        <Navbar />
        <div className="flex-grow flex flex-col">
          {children}
        </div>
        <Footer />
      </body>
    </html>
  );
}
