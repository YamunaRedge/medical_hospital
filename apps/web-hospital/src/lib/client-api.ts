/**
 * Browser calls to the API, through this site's /v1 proxy (first-party cookies, no CORS), with
 * the typed SDK. Patients sign in on the patient portal's session (portal_patient).
 */
import { createApiClient } from "@nmh/sdk";

export const publicApi = createApiClient({ baseUrl: "", portal: "web_hospital" });
export const patientApi = createApiClient({ baseUrl: "", portal: "portal_patient" });

/** The portal header for signed-in patient calls (the SDK types require it on those routes). */
export const PH = { "x-nmh-portal": "portal_patient" } as const;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Unwraps an openapi-fetch result, throwing ApiError with the API's error code. */
export async function unwrap<T>(p: Promise<{ data?: unknown; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await p;
  if (error || !response.ok) {
    const e = (error ?? {}) as { code?: string; message?: string };
    throw new ApiError(response.status, e.code ?? "error", e.message ?? `HTTP ${response.status}`);
  }
  return data as T;
}

export const idempotencyKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
