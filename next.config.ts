import type { NextConfig } from "next";

/**
 * The sandboxed chart page (step 61, D79): its own policy, without `unsafe-eval` or network. The `sandbox` directive keeps
 * it sandboxed even if opened outside its frame; only the app may frame it. Vega sets SVG styles through the CSSOM.
 */
const chartPagePolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src data:",
  "font-src 'none'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  "sandbox allow-scripts",
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // A sandboxed frame may navigate itself; the app's pages only let frames load the app's own pages (step 61).
        source: "/:path*",
        headers: [{ key: "Content-Security-Policy", value: "frame-src 'self'" }],
      },
      {
        source: "/assistant-chart/:path*",
        headers: [
          { key: "Content-Security-Policy", value: chartPagePolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=(), clipboard-write=()" },
        ],
      },
    ];
  },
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
