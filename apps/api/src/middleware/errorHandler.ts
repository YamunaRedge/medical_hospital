import type { NextFunction, Request, Response } from "express";
import type { ErrorCode } from "@nmh/contracts";
import { ApiError } from "../utils/ApiError.ts";

function sanitizeErrorMessage(message: string): string {
  return message
    .replace(/(\bpassword\s*(?:=|:)\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "$1[REDACTED]")
    .replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s/]+(@)/gi, "$1[REDACTED]$2");
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    code: "not_found",
    message: "Route not found",
    requestId: req.requestId,
  });
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof ApiError) {
    res.status(error.statusCode).json({
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
      requestId: req.requestId,
    });
    return;
  }

  if (error instanceof Error && "status" in error && typeof error.status === "number") {
    if (error.status === 400) {
      res.status(400).json({ code: "bad_request", message: "Malformed JSON or invalid request body", requestId: req.requestId });
      return;
    }
    if (error.status === 413) {
      res.status(413).json({ code: "payload_too_large", message: "Payload too large", requestId: req.requestId });
      return;
    }
    if (error.status === 415) {
      res.status(415).json({ code: "unsupported_media_type", message: "Unsupported media type", requestId: req.requestId });
      return;
    }
  }

  if (error instanceof Error && error.message === "Origin not allowed") {
    res.status(403).json({ code: "forbidden", message: "Cross-origin request refused", requestId: req.requestId });
    return;
  }

  if (error instanceof Error) {
    console.error("express_internal_error", {
      requestId: req.requestId,
      errorName: error.name,
      errorCode: "code" in error ? String(error.code) : undefined,
      errorMessage: sanitizeErrorMessage(error.message),
    });
  }

  res.status(500).json({
    code: "internal_error",
    message: "Internal error",
    requestId: req.requestId,
  } satisfies { code: ErrorCode; message: string; requestId: string });
}
