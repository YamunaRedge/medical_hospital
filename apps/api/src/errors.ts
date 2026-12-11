import type { FastifyError, FastifyInstance } from "fastify";
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from "fastify-type-provider-zod";
import { HTTP_STATUS_FOR, type ErrorCode, type ErrorResponse } from "@nmh/contracts";

/** Throw from any handler to return the standard error shape. */
export class ApiError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Every error leaves the API as {code, message, details, requestId}; internals never leak. */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | ApiError, req, reply) => {
    let body: ErrorResponse;
    if (err instanceof ApiError) {
      body = { code: err.code, message: err.message, details: err.details, requestId: req.id };
    } else if (hasZodFastifySchemaValidationErrors(err)) {
      body = {
        code: "validation_failed",
        message: "Request validation failed",
        details: err.validation.map((v) => ({ path: v.instancePath, message: v.message })),
        requestId: req.id,
      };
    } else if (isResponseSerializationError(err)) {
      req.log.error({ err }, "response failed its own schema");
      body = { code: "internal_error", message: "Internal error", requestId: req.id };
    } else if (err.statusCode === 413) {
      body = { code: "payload_too_large", message: "Payload too large", requestId: req.id };
    } else if (err.statusCode === 415) {
      body = { code: "unsupported_media_type", message: "Unsupported media type", requestId: req.id };
    } else if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
      // Plugin errors (auth, rate limit, ...) keep their meaning; the message stays generic.
      const byStatus: Record<number, [ErrorCode, string]> = {
        401: ["unauthenticated", "Authentication required"],
        403: ["forbidden", "Not allowed"],
        404: ["not_found", "Not found"],
        409: ["conflict", "Conflict"],
        429: ["rate_limited", "Too many requests"],
      };
      const [code, message] = byStatus[err.statusCode] ?? ["bad_request", "Bad request"];
      body = { code, message, requestId: req.id };
    } else {
      req.log.error({ err }, "unhandled error");
      body = { code: "internal_error", message: "Internal error", requestId: req.id };
    }
    return reply.status(HTTP_STATUS_FOR[body.code]).send(body);
  });

  app.setNotFoundHandler((req, reply) => {
    const body: ErrorResponse = { code: "not_found", message: "Route not found", requestId: req.id };
    return reply.status(404).send(body);
  });
}
