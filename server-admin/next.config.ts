import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { SECURITY_HEADERS } from "./src/lib/security-headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const serverAppUrl = process.env.SERVER_APP_URL ?? "http://localhost:3001";

// Rewrites are compiled into the build, so a deployment without the variable would proxy to localhost.
if (process.env.VERCEL_ENV && !process.env.SERVER_APP_URL) {
  throw new Error("SERVER_APP_URL is required to build on Vercel");
}

const nextConfig: NextConfig = {
  // Cache Components is intentionally off: simple request-time rendering for this CRUD app.
  transpilePackages: ["server-app"],
  // The browser only talks to this origin; /api/* is proxied to server-app.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${serverAppUrl}/api/:path*` }];
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Must stay after the rule above (the last match wins): the reset token is in the URL, never leak it via Referer.
      { source: "/reset-password", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  images: {
    remotePatterns: [
      // next/image throws for URLs outside these patterns: a custom SUPABASE_URL domain needs this updated.
      { protocol: "https", hostname: "*.supabase.co", port: "", pathname: "/storage/v1/object/public/*/trips/**", search: "" },
    ],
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

export default withNextIntl(nextConfig);
