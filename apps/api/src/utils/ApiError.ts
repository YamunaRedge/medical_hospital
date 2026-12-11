import type { ErrorCode } from "@nmh/contracts";
import { HTTP_STATUS_FOR } from "@nmh/contracts";

const apiErrors = new WeakSet<object>();

export function isApiError(error: unknown): error is ApiError {
  return typeof error === "object" && error !== null && apiErrors.has(error);
}

export class ApiError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    apiErrors.add(this);
  }

  get statusCode(): number {
    return HTTP_STATUS_FOR[this.code];
  }
}
