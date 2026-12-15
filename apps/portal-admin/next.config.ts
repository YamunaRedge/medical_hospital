import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// One .env for the monorepo (root), like the API and the public site.
const rootEnv = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

function apiBaseUrl(): string {
  if (process.env.RENDER !== "true") {
    return process.env.API_INTERNAL_URL ?? process.env.API_PUBLIC_URL ?? "http://localhost:4000";
  }

  const value = process.env.API_PUBLIC_URL?.trim();
  if (!value) throw new Error("API_PUBLIC_URL is required on Render");

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("API_PUBLIC_URL must be an absolute URL on Render");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    url.protocol !== "https:" ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    host === "0.0.0.0" ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  ) {
    throw new Error("API_PUBLIC_URL must be a public HTTPS URL on Render");
  }

  return value.replace(/\/+$/, "");
}

const api = apiBaseUrl();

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
