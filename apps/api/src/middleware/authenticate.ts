import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ApiError } from "../utils/ApiError.ts";
import type { AuthContext } from "./requestId.ts";

export type AuthenticationResolver = (req: Request) => Promise<AuthContext | null>;

export function authenticate(resolver?: AuthenticationResolver): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!resolver) {
        req.authContext = undefined;
        next();
        return;
      }
      req.authContext = (await resolver(req)) ?? undefined;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireAuthentication(req: Request, _res: Response, next: NextFunction): void {
  if (!req.authContext) {
    next(new ApiError("unauthenticated", "Authentication required"));
    return;
  }
  next();
}
