import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { apiBaseUrl } from "./src/lib/deployment-urls.ts";

// One .env for the monorepo (root), like the API and the scripts.
const rootEnv = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const api = apiBaseUrl();

const config: NextConfig = {
  // NEXT_DIST_DIR lets a new build go to a side folder while the running site keeps serving .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@nmh/ui", "@nmh/sdk"],
  // The browser talks to the API through this origin: first-party session cookie, no CORS.
  async rewrites() {
    return [
      { source: "/assets/:path*", destination: `${api}/assets/:path*` },
      { source: "/nmh_uploads/:path*", destination: `${api}/nmh_uploads/:path*` },
      { source: "/v1/:path*", destination: `${api}/v1/:path*` },
    ];
  },
  images: {
    remotePatterns: [],
    formats: ["image/avif", "image/webp"],
    qualities: [75, 95],
    unoptimized: process.env.RENDER === "true",
    // The drawn placeholders are SVG; they are served as images only (sandboxed by this CSP).
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    dangerouslyAllowLocalIP: true,
  },
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }] }];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(config);
