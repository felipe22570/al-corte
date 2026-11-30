import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // H13 built the interface under /v2; saved links and bookmarks land on the definitive routes (step 56).
  async redirects() {
    return [
      { source: "/v2", destination: "/", permanent: true },
      { source: "/v2/:path*", destination: "/:path*", permanent: true },
    ];
  },
  experimental: {
    // F22: the monthly file (up to 1 MB, checked by the app with its own message) travels inside a Server Action.
    serverActions: { bodySizeLimit: "2mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
