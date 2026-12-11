/**
 * Authentication and authorisation for every request.
 *
 * Cookies: each portal has its own pair, because in dev every portal talks to the same API
 * host (localhost:4000) and cookies are per host, not per port:
 *   nmh_at_<portal>  access token, 15 min, path /       signed {sid, p, exp}; checked against the live session row
 *   nmh_rt_<portal>  refresh token, 30 days, path /v1/auth   random; only its SHA-256 is stored; rotates on use
 * The calling app says which portal it is with the X-NMH-Portal header.
 * All cookies: HttpOnly, SameSite=Lax, Secure in production, Domain=COOKIE_DOMAIN in production (SSO).
 *
 * CSRF: SameSite=Lax blocks cross-site POSTs carrying cookies in modern browsers; in addition
 * every unsafe request that carries an Origin header must come from an allowed origin, and the
 * API only parses application/json bodies (no form or text/plain "simple" requests).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from "fastify";
import fp from "fastify-plugin";
import { canUsePortal, Portal, type PermissionKey, type RoleKey } from "@nmh/contracts";
import type { Prisma } from "@nmh/db";
import { metaOf, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { randomUUID } from "node:crypto";
import { randomToken, sha256Hex, signToken, verifyToken } from "../lib/crypto.ts";

export const PORTAL_HEADER = "x-nmh-portal";
export const accessCookie = (portal: Portal) => `nmh_at_${portal}`;
export const refreshCookie = (portal: Portal) => `nmh_rt_${portal}`;
export const REFRESH_PATH = "/v1/auth";

interface AccessClaims {
  sid: string;
  p: Portal;
  exp: number; // unix seconds
}

const sessionInclude = {
  user: {
    include: {
      roles: { include: { role: { include: { permissions: { include: { permission: { select: { key: true } } } } } } } },
      totp: { select: { enabledAt: true } },
    },
  },
} satisfies Prisma.SessionInclude;

export function portalFromHeader(req: FastifyRequest): Portal | null {
  // EventSource cannot send headers: SSE streams (GET /v1/stream/...) may name the portal in the query.
  const fromQuery = req.method === "GET" && req.url.startsWith("/v1/stream/") ? (req.query as { portal?: unknown } | undefined)?.portal : undefined;
  const raw = req.headers[PORTAL_HEADER] ?? fromQuery;
  const parsed = Portal.safeParse(typeof raw === "string" ? raw : undefined);
  return parsed.success ? parsed.data : null;
}

/** Loads the full auth context for a session id, or null if it is not usable. */
export async function loadAuthContext(deps: Deps, sessionId: string, portal: Portal): Promise<{ ctx: AuthContext | null; failure: AuthFailure }> {
  const s = await deps.db.session.findUnique({ where: { id: sessionId }, include: sessionInclude });
  const now = deps.now();
  if (!s || s.portal !== portal || s.revokedAt) return { ctx: null, failure: "unauthenticated" };
  if (s.expiresAt <= now) return { ctx: null, failure: "session_expired" };
  if (s.user.status !== "active") return { ctx: null, failure: "unauthenticated" };
  const roles = s.user.roles.map((r) => r.role.key as RoleKey);
  // Roles can change after sign-in: a session only works while the account may still use its portal.
  if (!canUsePortal(roles, portal)) return { ctx: null, failure: "unauthenticated" };
  const permissions = new Set(s.user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key as PermissionKey)));
  if (now.getTime() - s.lastSeenAt.getTime() > 60_000) {
    await deps.db.session.update({ where: { id: s.id }, data: { lastSeenAt: now } }).catch(() => undefined);
  }
  return {
    ctx: {
      userId: s.userId,
      sessionId: s.id,
      portal,
      roles,
      permissions,
      displayName: s.user.displayName,
      patientId: s.user.patientId,
      preferredLocale: s.user.preferredLocale,
      totpEnabled: Boolean(s.user.totp?.enabledAt),
    },
    failure: null,
  };
}
type AuthFailure = FastifyRequest["authFailure"];

export function allowedOrigin(deps: Deps, origin: string): boolean {
  if (deps.config.corsOrigins.includes(origin)) return true;
  try {
    return new URL(deps.config.apiPublicUrl).origin === origin;
  } catch {
    return false;
  }
}

export const authPlugin = fp(async (app: FastifyInstance) => {
  app.decorateRequest("auth", null);
  app.decorateRequest("authFailure", null);

  app.addHook("onRequest", async (req) => {
    req.auth = null;
    req.authFailure = null;

    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.headers.origin;
      if (typeof origin === "string" && origin !== "null" && !allowedOrigin(app.deps, origin)) {
        throw new ApiError("csrf_failed", "Cross-site request refused");
      }
      if (origin === "null") throw new ApiError("csrf_failed", "Cross-site request refused");
    }

    const portal = portalFromHeader(req);
    if (!portal) return;
    const token = req.cookies[accessCookie(portal)];
    if (!token) return;
    const claims = verifyToken<AccessClaims>(app.deps.keys.access, token);
    if (!claims || claims.p !== portal || typeof claims.sid !== "string") {
      req.authFailure = "unauthenticated";
      return;
    }
    if (claims.exp * 1000 <= app.deps.now().getTime()) {
      req.authFailure = "session_expired";
      return;
    }
    const { ctx, failure } = await loadAuthContext(app.deps, claims.sid, portal);
    req.auth = ctx;
    req.authFailure = failure;
  });
});

export function requireAuth(req: FastifyRequest): AuthContext {
  if (req.auth) return req.auth;
  if (req.authFailure === "session_expired") throw new ApiError("session_expired", "Session expired; refresh or sign in again");
  throw new ApiError("unauthenticated", "Sign in required");
}

/** preHandler: signed-in AND holds the permission. Denials are audit-logged (rbac.denied). */
export function requirePermission(permission: PermissionKey): preHandlerAsyncHookHandler {
  return async function (this: FastifyInstance, req) {
    const auth = requireAuth(req);
    if (auth.permissions.has(permission)) return;
    await writeAudit(this.deps.db, metaOf(req), {
      action: "rbac.denied",
      entity: "route",
      entityId: `${req.method} ${req.routeOptions.url ?? req.url}`,
      after: { permission, portal: auth.portal },
    });
    throw new ApiError("forbidden", "You do not have permission for this action", { permission });
  };
}

export const requireSignedIn: preHandlerAsyncHookHandler = async (req) => {
  requireAuth(req);
};

/** Audits a denial decided inside a handler (ownership, privileged roles) and returns the error to throw. */
export async function denied(deps: Deps, req: FastifyRequest, reason: string, entity = "route", entityId?: string): Promise<ApiError> {
  await writeAudit(deps.db, metaOf(req), {
    action: "rbac.denied",
    entity,
    entityId: entityId ?? `${req.method} ${req.routeOptions.url ?? req.url}`,
    after: { reason },
  });
  return new ApiError("forbidden", "You do not have permission for this action");
}

// ------------------------------------------------------------------ sessions

export interface IssuedSession {
  sessionId: string;
  refreshToken: string;
  expiresAt: Date;
}

export async function createSession(
  tx: Prisma.TransactionClient,
  deps: Deps,
  // familyId: inherited by refresh rotation and SSO; a fresh sign-in starts a new family.
  args: { userId: string; portal: Portal; ip: string | null; userAgent: string | null; rotatedFromId?: string; expiresAt?: Date; familyId?: string | null },
): Promise<IssuedSession> {
  const refreshToken = randomToken(32);
  const expiresAt = args.expiresAt ?? new Date(deps.now().getTime() + deps.config.auth.refreshTtlSec * 1000);
  const s = await tx.session.create({
    data: {
      userId: args.userId,
      portal: args.portal,
      refreshTokenHash: sha256Hex(refreshToken),
      rotatedFromId: args.rotatedFromId ?? null,
      familyId: args.familyId ?? randomUUID(),
      ip: args.ip,
      userAgent: args.userAgent,
      deviceLabel: deviceLabel(args.userAgent),
      expiresAt,
    },
    select: { id: true },
  });
  return { sessionId: s.id, refreshToken, expiresAt };
}

function deviceLabel(ua: string | null): string | null {
  if (!ua) return null;
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Other";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "App";
  return `${browser} on ${os}`;
}

function cookieBase(deps: Deps) {
  return { httpOnly: true, sameSite: "lax" as const, secure: deps.config.cookieSecure, domain: deps.config.cookieDomain };
}

export function setSessionCookies(reply: FastifyReply, deps: Deps, portal: Portal, s: IssuedSession): void {
  const exp = Math.floor(deps.now().getTime() / 1000) + deps.config.auth.accessTtlSec;
  const access = signToken(deps.keys.access, { sid: s.sessionId, p: portal, exp } satisfies AccessClaims);
  reply.setCookie(accessCookie(portal), access, { ...cookieBase(deps), path: "/", maxAge: deps.config.auth.accessTtlSec });
  reply.setCookie(refreshCookie(portal), s.refreshToken, {
    ...cookieBase(deps),
    path: REFRESH_PATH,
    maxAge: Math.max(1, Math.floor((s.expiresAt.getTime() - deps.now().getTime()) / 1000)),
  });
}

export function clearSessionCookies(reply: FastifyReply, deps: Deps, portal: Portal): void {
  reply.clearCookie(accessCookie(portal), { ...cookieBase(deps), path: "/" });
  reply.clearCookie(refreshCookie(portal), { ...cookieBase(deps), path: REFRESH_PATH });
}
