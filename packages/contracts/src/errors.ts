import { z } from "zod";

/** Stable machine-readable error codes. */
export const ErrorCode = z.enum([
  "bad_request",
  "validation_failed",
  "unauthenticated",
  "invalid_credentials",
  "totp_required",
  "otp_expired",
  "session_expired",
  "account_locked",
  "forbidden",
  "csrf_failed",
  "not_found",
  "conflict",
  "duplicate_suspected",
  "slot_unavailable",
  "idempotency_conflict",
  "rate_limited",
  "payload_too_large",
  "unsupported_media_type",
  "not_ready",
  "internal_error",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** The one error format every endpoint returns: {code, message, details, requestId}. */
export const ErrorResponse = z.object({
  code: ErrorCode,
  message: z.string(),
  details: z.unknown().optional(),
  requestId: z.string(),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;

export const HTTP_STATUS_FOR: Record<ErrorCode, number> = {
  bad_request: 400,
  validation_failed: 400,
  unauthenticated: 401,
  invalid_credentials: 401,
  totp_required: 401,
  otp_expired: 401,
  session_expired: 401,
  account_locked: 423,
  forbidden: 403,
  csrf_failed: 403,
  not_found: 404,
  conflict: 409,
  duplicate_suspected: 409,
  slot_unavailable: 409,
  idempotency_conflict: 409,
  rate_limited: 429,
  payload_too_large: 413,
  unsupported_media_type: 415,
  not_ready: 503,
  internal_error: 500,
};
