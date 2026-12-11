/**
 * Browser calls to the API through this app's /v1 proxy (first-party cookies on the admin origin,
 * no CORS), signed in on the admin portal's own session (portal_admin). An expired access cookie is
 * refreshed once and the call retried; a failed refresh means "sign in again".
 */
import { createApiClient } from "@nmh/sdk";

export const PORTAL = "portal_admin" as const;
export const PH = { "x-nmh-portal": PORTAL } as const;

let refreshing: Promise<boolean> | null = null;
async function refreshOnce(): Promise<boolean> {
  refreshing ??= fetch("/v1/auth/refresh", { method: "POST", headers: PH, credentials: "same-origin" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

const NO_RETRY = /\/v1\/auth\/(login|refresh|logout)/;

async function adminFetch(input: Request | URL | string, init?: RequestInit): Promise<Response> {
  const req = input instanceof Request ? input : new Request(input, init);
  const retry = req.clone();
  const res = await fetch(req);
  if (res.status !== 401 || NO_RETRY.test(req.url)) return res;
  const body = (await res.clone().json().catch(() => ({}))) as { code?: string };
  if (body.code !== "session_expired" && body.code !== "unauthenticated") return res;
  if (!(await refreshOnce())) return res;
  return fetch(retry);
}

export const api = createApiClient({ baseUrl: "", portal: PORTAL, fetch: adminFetch });

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** Unwraps an openapi-fetch result, throwing ApiError with the API's error code and details. */
export async function unwrap<T>(p: Promise<{ data?: unknown; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await p;
  if (error || !response.ok) {
    const e = (error ?? {}) as { code?: string; message?: string; details?: unknown };
    throw new ApiError(response.status, e.code ?? "error", e.message ?? `HTTP ${response.status}`, e.details);
  }
  return data as T;
}

type Loose = (p: string, o: unknown) => Promise<{ data?: unknown; error?: unknown; response: Response }>;

/** Plain GET for routes whose response types are loose in the SDK. */
export async function getJson<T>(path: string): Promise<T> {
  return unwrap<T>((api.GET as unknown as Loose)(path, { params: { header: PH } }));
}

/** POST / PUT / DELETE for generic routes (the catalog's paths are generated per content type). */
export async function sendJson<T>(method: "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const fn = (method === "POST" ? api.POST : method === "PUT" ? api.PUT : api.DELETE) as unknown as Loose;
  return unwrap<T>(fn(path, { params: { header: PH }, ...(body === undefined ? {} : { body }) }));
}
