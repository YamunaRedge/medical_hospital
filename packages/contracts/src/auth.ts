import { z } from "zod";
import { Id, IndianMobile, IsoDateTime, Locale } from "./primitives.ts";
import { PermissionKeySchema, Portal, RoleKey } from "./rbac.ts";

/** Staff sign-in: email or username + password, plus a TOTP code when 2FA is on. */
export const LoginRequest = z
  .object({
    identifier: z.string().trim().min(3).max(254).describe("Email or username"),
    password: z.string().min(1).max(256),
    portal: Portal,
    totp: z.string().regex(/^\d{6}$/).optional(),
  })
  .strict();
export type LoginRequest = z.infer<typeof LoginRequest>;

export const OtpRequest = z.object({ mobile: IndianMobile }).strict();
export const OtpRequestAccepted = z.object({
  status: z.literal("sent"),
  expiresInSeconds: z.number().int(),
  resendAfterSeconds: z.number().int(),
  /** DEMO build only (development): the mock code, shown on screen. Never present in production. */
  demoCode: z.string().optional(),
});

export const OtpVerify = z
  .object({
    mobile: IndianMobile,
    code: z.string().regex(/^\d{6}$/, "6 digits"),
    portal: Portal,
  })
  .strict();

export const Me = z.object({
  userId: Id,
  displayName: z.string(),
  portal: Portal,
  roles: z.array(RoleKey),
  permissions: z.array(PermissionKeySchema),
  preferredLocale: Locale,
  patientId: Id.nullable(),
  totpEnabled: z.boolean(),
  sessionId: Id,
});
export type Me = z.infer<typeof Me>;

export const SessionInfo = z.object({
  id: Id,
  portal: Portal,
  deviceLabel: z.string().nullable(),
  userAgent: z.string().nullable(),
  ip: z.string().nullable(),
  createdAt: IsoDateTime,
  lastSeenAt: IsoDateTime,
  expiresAt: IsoDateTime,
  current: z.boolean(),
});
export const SessionList = z.object({ items: z.array(SessionInfo) });

export const SwitchPortalRequest = z.object({ targetPortal: Portal }).strict();
export const ExchangeCode = z.object({ code: z.string(), targetPortal: Portal, expiresAt: IsoDateTime });
export const ExchangeRequest = z.object({ code: z.string().min(20).max(128) }).strict();

export const TotpSetup = z.object({ otpauthUrl: z.string(), secret: z.string().describe("Base32; shown once") });
export const TotpCode = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();

export const PasswordChange = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: z.string().min(12, "At least 12 characters").max(256),
  })
  .strict();

export const Ok = z.object({ ok: z.literal(true) });
