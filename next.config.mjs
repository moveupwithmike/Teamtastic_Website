/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      { source: "/games/zoom-in", destination: "/games/zoom-in-image", permanent: true },
      ...["success", "cancelled"].map((payment) => ({
      source: "/",
      has: [{ type: "query", key: "payment", value: payment }],
      destination: "/payment/return",
      permanent: false,
      })),
    ];
  },
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/array/:path*",
        destination: "https://us-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
