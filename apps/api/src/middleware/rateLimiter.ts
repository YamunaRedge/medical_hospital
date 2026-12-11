import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ApiError } from "../utils/ApiError.ts";

export interface PostgresCompatibleRateLimitStore {
  consume(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean; remaining: number; retryAfterMs: number }>;
}

export function preparePostgresRateLimiter(store: PostgresCompatibleRateLimitStore | null): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!store) {
      next();
      return;
    }
    try {
      const result = await store.consume(req.ip ?? "unknown", 300, 60_000);
      if (!result.allowed) next(new ApiError("rate_limited", "Too many requests", { retryAfterMs: result.retryAfterMs }));
      else next();
    } catch (error) {
      next(error);
    }
  };
}
