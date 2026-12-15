import type { NextFunction, Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "./errorHandler.ts";

describe("Express error logging", () => {
  afterEach(() => vi.restoreAllMocks());

  it("preserves PostgreSQL authentication diagnostics without exposing credentials", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const req = { requestId: "request-123" } as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;

    errorHandler(Object.assign(new Error('password authentication failed for user "nmh_app"'), { code: "28P01" }), req, res, vi.fn() as NextFunction);

    expect(log).toHaveBeenCalledWith(
      "express_internal_error",
      expect.objectContaining({
        errorCode: "28P01",
        errorMessage: 'password authentication failed for user "nmh_app"',
      }),
    );
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it("redacts password assignments and PostgreSQL URL credentials", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const req = { requestId: "request-456" } as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const error = new Error(
      "connection failed: password='secret-value', url=postgresql://nmh_app:another-secret@db.example/nmh",
    );

    errorHandler(error, req, res, vi.fn() as NextFunction);

    const details = log.mock.calls[0]?.[1] as { errorMessage: string };
    expect(details.errorMessage).toBe(
      "connection failed: password=[REDACTED], url=postgresql://nmh_app:[REDACTED]@db.example/nmh",
    );
    expect(details.errorMessage).not.toContain("secret-value");
    expect(details.errorMessage).not.toContain("another-secret");
  });
});
