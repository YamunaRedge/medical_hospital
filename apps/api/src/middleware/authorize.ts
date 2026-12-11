import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ApiError } from "../utils/ApiError.ts";

export function requirePermission(permission: string): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.authContext?.permissions.has(permission)) {
      next(new ApiError("forbidden", "You do not have permission for this action", { permission }));
      return;
    }
    next();
  };
}

export function requireRole(role: string): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.authContext?.roles.includes(role)) {
      next(new ApiError("forbidden", "You do not have the required role", { role }));
      return;
    }
    next();
  };
}
