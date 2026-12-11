/**
 * Typed API client used by every frontend. `schema.d.ts` is GENERATED from
 * the API's OpenAPI document (pnpm sdk:generate); never edit it by hand.
 * CI regenerates it and fails if the committed copy is stale.
 */
import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./schema.d.ts";

export type { paths };
export type ApiClient = Client<paths>;

export interface ApiClientOptions {
  baseUrl: string;
  /** Inject for SSR, tests or instrumentation. Defaults to global fetch. */
  fetch?: typeof fetch;
  /** Propagated as x-request-id for tracing across apps. */
  requestId?: string;
  /** Which portal this app is (sent as X-NMH-Portal; selects the portal's session cookie). */
  portal?: string;
}

export function createApiClient({ baseUrl, fetch: fetchImpl, requestId, portal }: ApiClientOptions): ApiClient {
  return createClient<paths>({
    baseUrl,
    credentials: "include", // session cookies (httpOnly) travel with every call
    headers: { ...(requestId ? { "x-request-id": requestId } : {}), ...(portal ? { "x-nmh-portal": portal } : {}) },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  });
}
