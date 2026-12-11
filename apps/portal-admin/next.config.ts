import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// One .env for the monorepo (root), like the API and the public site.
const rootEnv = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const api = process.env.API_INTERNAL_URL ?? process.env.API_PUBLIC_URL ?? "http://localhost:4000";

/**
 * The admin panel is its own app on its own port (3110), served under /admin. Nothing on the public
 * website links here. The browser reaches the API through this origin's /v1 proxy.
 */
const config: NextConfig = {
  basePath: "/admin",
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@nmh/sdk", "@nmh/contracts"],
  async rewrites() {
    // basePath: false, so the browser calls /v1/... (not /admin/v1/...).
    return [{ source: "/v1/:path*", destination: `${api}/v1/:path*`, basePath: false }];
  },
  async redirects() {
    return [{ source: "/", destination: "/admin", basePath: false, permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          // Staff tool: never indexed by search engines.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default config;
