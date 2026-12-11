import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  ErrorResponse,
  ExchangeCode,
  ExchangeRequest,
  IdParam,
  LoginRequest,
  Me,
  Ok,
  OtpRequest,
  OtpRequestAccepted,
  OtpVerify,
  PasswordChange,
  SessionList,
  SwitchPortalRequest,
  TotpCode,
  TotpSetup,
  type Portal,
} from "@nmh/contracts";
import type { Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { loadAuthContext, portalFromHeader, requireAuth, requireSignedIn } from "../plugins/auth.ts";
import * as auth from "../services/auth.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 423: ErrorResponse, 429: ErrorResponse } as const;
const PortalHeader = z.object({ "x-nmh-portal": z.string().describe("Which portal is calling (portal_admin, portal_patient, ...)") }).passthrough();

async function meFor(deps: Deps, sessionId: string, portal: Portal) {
  const { ctx } = await loadAuthContext(deps, sessionId, portal);
  if (!ctx) throw new ApiError("internal_error", "Session could not be loaded");
  return auth.meOf(ctx);
}

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const loginLimit = { rateLimit: { max: deps.config.rateLimit.loginPerMinute, timeWindow: "1 minute" } };
  const otpLimit = { rateLimit: { max: deps.config.rateLimit.otpPerMinute, timeWindow: "1 minute" } };

  app.post("/login", {
    config: loginLimit,
    schema: { tags: ["auth"], summary: "Staff sign-in (password, plus TOTP when enabled)", body: LoginRequest, response: { 200: Me, ...errors } },
    handler: async (req, reply) => {
      const sid = await auth.login(deps, req, reply, req.body);
      return meFor(deps, sid, req.body.portal);
    },
  });

  app.post("/otp/request", {
    config: otpLimit,
    schema: {
      tags: ["auth"],
      summary: "Send a 6-digit sign-in code to a mobile (patients)",
      description: "Always answers 202 for a well-formed number, whether or not an account exists.",
      body: OtpRequest,
      response: { 202: OtpRequestAccepted, ...errors, 503: ErrorResponse },
    },
    handler: async (req, reply) => reply.status(202).send(await auth.requestOtp(deps, req, req.body.mobile)),
  });

  app.post("/otp/verify", {
    config: otpLimit,
    schema: { tags: ["auth"], summary: "Sign in with the mobile code", body: OtpVerify, response: { 200: Me, ...errors } },
    handler: async (req, reply) => {
      const sid = await auth.verifyOtp(deps, req, reply, req.body);
      return meFor(deps, sid, req.body.portal);
    },
  });

  app.post("/refresh", {
    schema: { tags: ["auth"], summary: "Rotate the refresh cookie and issue a new access cookie", headers: PortalHeader, response: { 200: Me, 409: ErrorResponse, ...errors } },
    handler: async (req, reply) => {
      const portal = portalFromHeader(req);
      if (!portal) throw new ApiError("bad_request", "X-NMH-Portal header is required");
      const sid = await auth.refresh(deps, req, reply, portal);
      return meFor(deps, sid, portal);
    },
  });

  app.post("/sso", {
    config: loginLimit,
    schema: {
      tags: ["auth"],
      summary: "Single sign-on: open this portal from a session on another portal",
      description:
        "Uses any live refresh cookie the browser holds for another portal (production: parent-domain cookies via COOKIE_DOMAIN; dev: all portals share the API host). The account's roles must allow this portal.",
      headers: PortalHeader,
      response: { 200: Me, ...errors },
    },
    handler: async (req, reply) => {
      const portal = portalFromHeader(req);
      if (!portal) throw new ApiError("bad_request", "X-NMH-Portal header is required");
      const sid = await auth.sso(deps, req, reply, portal);
      return meFor(deps, sid, portal);
    },
  });

  app.post("/logout", {
    preHandler: requireSignedIn,
    schema: { tags: ["auth"], summary: "End this session", headers: PortalHeader, response: { 200: Ok, ...errors } },
    handler: async (req, reply) => {
      await auth.logout(deps, req, reply, requireAuth(req));
      return { ok: true as const };
    },
  });

  app.get("/me", {
    preHandler: requireSignedIn,
    schema: { tags: ["auth"], summary: "Who am I (roles and permissions for this portal)", headers: PortalHeader, response: { 200: Me, ...errors } },
    handler: async (req) => auth.meOf(requireAuth(req)),
  });

  app.get("/sessions", {
    preHandler: requireSignedIn,
    schema: { tags: ["auth"], summary: "My active sessions (device list)", headers: PortalHeader, response: { 200: SessionList, ...errors } },
    handler: async (req) => ({ items: await auth.listSessions(deps, requireAuth(req)) }),
  });

  app.delete("/sessions/:id", {
    preHandler: requireSignedIn,
    schema: { tags: ["auth"], summary: "Sign out one of my devices", headers: PortalHeader, params: IdParam, response: { 200: Ok, 404: ErrorResponse, ...errors } },
    handler: async (req) => {
      await auth.revokeSession(deps, req, requireAuth(req), req.params.id);
      return { ok: true as const };
    },
  });

  // Dev only: with COOKIE_DOMAIN (production) every portal shares cookies and /sso covers SSO,
  // so the code-exchange routes do not exist there at all.
  if (!deps.config.cookieDomain) {
    app.post("/switch-portal", {
      preHandler: requireSignedIn,
      schema: {
        tags: ["auth"],
        summary: "One-time code to open another portal (dev SSO)",
        description: "In production one parent-domain cookie covers every portal. In dev each portal is a separate origin, so the current portal asks for a 60-second one-time code and the target portal redeems it at /v1/auth/exchange.",
        headers: PortalHeader,
        body: SwitchPortalRequest,
        response: { 200: ExchangeCode, ...errors },
      },
      handler: async (req) => {
        const r = await auth.switchPortal(deps, req, requireAuth(req), req.body.targetPortal);
        return { ...r, expiresAt: r.expiresAt.toISOString() };
      },
    });

    app.post("/exchange", {
      config: loginLimit,
      schema: { tags: ["auth"], summary: "Redeem a switch-portal code; signs in to the target portal", body: ExchangeRequest, response: { 200: Me, ...errors } },
      handler: async (req, reply) => {
        const { sessionId, portal } = await auth.exchange(deps, req, reply, req.body.code);
        return meFor(deps, sessionId, portal);
      },
    });
  }

  app.post("/2fa/setup", {
    preHandler: requireSignedIn,
    schema: { tags: ["auth"], summary: "Start TOTP setup (staff)", headers: PortalHeader, response: { 200: TotpSetup, 409: ErrorResponse, ...errors } },
    handler: async (req) => auth.totpSetup(deps, req, requireAuth(req)),
  });

  app.post("/2fa/enable", {
    preHandler: requireSignedIn,
    config: loginLimit,
    schema: { tags: ["auth"], summary: "Confirm TOTP setup with a code", headers: PortalHeader, body: TotpCode, response: { 200: Ok, 409: ErrorResponse, ...errors } },
    handler: async (req) => {
      await auth.totpEnable(deps, req, requireAuth(req), req.body.code);
      return { ok: true as const };
    },
  });

  app.post("/2fa/disable", {
    preHandler: requireSignedIn,
    config: loginLimit,
    schema: { tags: ["auth"], summary: "Turn TOTP off (needs a current code)", headers: PortalHeader, body: TotpCode, response: { 200: Ok, 409: ErrorResponse, ...errors } },
    handler: async (req) => {
      await auth.totpDisable(deps, req, requireAuth(req), req.body.code);
      return { ok: true as const };
    },
  });

  app.post("/password", {
    preHandler: requireSignedIn,
    config: loginLimit,
    schema: { tags: ["auth"], summary: "Change my password (signs out my other devices)", headers: PortalHeader, body: PasswordChange, response: { 200: Ok, ...errors } },
    handler: async (req) => {
      const a = requireAuth(req);
      await auth.changePassword(deps, req, a, req.body.currentPassword, req.body.newPassword);
      return { ok: true as const };
    },
  });
};
