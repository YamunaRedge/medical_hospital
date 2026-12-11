/**
 * Server-side reads of the public API, through the typed SDK (packages/sdk).
 * Every read is cached by Next for 60 s and tagged, so the API's signed revalidate call
 * (after a publish) refreshes the pages at once (see app/api/revalidate).
 * The public endpoints return loose records; the shapes the pages rely on are declared in types.ts.
 */
import "server-only";
import { hkdfSync } from "node:crypto";
import { createApiClient, type paths } from "@nmh/sdk";

const baseUrl = process.env.API_INTERNAL_URL ?? process.env.API_PUBLIC_URL ?? "http://localhost:4000";

/**
 * Page renders all reach the API from this server's address; the site-read token (same HKDF as
 * apps/api keys.siteRead) tells the API they are not one visitor, so they are not rate-limited
 * together. Server-side only: it never reaches the browser.
 */
const siteToken = process.env.SESSION_SECRET ? Buffer.from(hkdfSync("sha256", process.env.SESSION_SECRET, "nmh-api", "nmh:site-read", 32)).toString("hex") : null;

export class ApiNotFound extends Error {}

function client(tags: string[], revalidate: number) {
  return createApiClient({
    baseUrl,
    portal: "web_hospital",
    fetch: (input: Request | URL | string, init?: RequestInit) => {
      // openapi-fetch passes a Request whose headers carry the portal header; add the token to those.
      if (siteToken && input instanceof Request) input.headers.set("x-nmh-site-token", siteToken);
      else if (siteToken) init = { ...init, headers: { ...Object.fromEntries(new Headers(init?.headers).entries()), "x-nmh-site-token": siteToken } };
      return fetch(input, { ...init, next: { revalidate, tags: ["public", ...tags] } });
    },
  });
}

/** Every API path that has a GET operation (from the generated OpenAPI types). */
type Paths = { [K in keyof paths]: paths[K] extends { get: infer G } ? ([G] extends [never | undefined] ? never : K) : never }[keyof paths];

/** GET a public endpoint; throws ApiNotFound on 404 and Error on anything else. */
export async function get<T>(path: Paths | (string & {}), opts: { params?: Record<string, unknown>; tags?: string[]; revalidate?: number } = {}): Promise<T> {
  const c = client(opts.tags ?? [], opts.revalidate ?? 60);
  const { data, error, response } = await (c.GET as unknown as (p: string, o: unknown) => Promise<{ data?: unknown; error?: unknown; response: Response }>)(path as string, { params: opts.params ?? {} });
  if (response.status === 404) throw new ApiNotFound(String(path));
  if (error || data === undefined) throw new Error(`API ${String(path)} failed: HTTP ${response.status}`);
  return data as T;
}
