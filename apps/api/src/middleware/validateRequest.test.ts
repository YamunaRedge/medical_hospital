import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../utils/ApiError.ts";
import { validateRequest } from "./validateRequest.ts";

describe("Zod request validation", () => {
  it("accepts valid input", () => {
    const next = vi.fn();
    const req = { body: { name: "Narayana" } } as Request;
    validateRequest({ body: z.object({ name: z.string() }).strict() })(req, {} as Response, next as NextFunction);
    expect(next).toHaveBeenCalledWith();
  });

  it("returns a standard validation ApiError", () => {
    const next = vi.fn();
    const req = { body: {} } as Request;
    validateRequest({ body: z.object({ name: z.string() }).strict() })(req, {} as Response, next as NextFunction);
    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(ApiError);
  });
});
