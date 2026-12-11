import { z } from "zod";
import { Id, IndianMobile, IsoDateTime, Locale, PageQuery, pageOf } from "./primitives.ts";
import { PermissionKeySchema, RoleKey } from "./rbac.ts";

// ---------------- users and roles ----------------
export const UserStatus = z.enum(["active", "disabled"]);

export const AdminUser = z.object({
  id: Id,
  displayName: z.string(),
  email: z.string().nullable(),
  username: z.string().nullable(),
  mobile: z.string().nullable(),
  status: UserStatus,
  roles: z.array(RoleKey),
  lockedUntil: IsoDateTime.nullable(),
  lastLoginAt: IsoDateTime.nullable(),
  totpEnabled: z.boolean(),
  createdAt: IsoDateTime,
});
export type AdminUser = z.infer<typeof AdminUser>;
export const AdminUserPage = pageOf(AdminUser);

export const AdminUserQuery = PageQuery.extend({
  q: z.string().trim().min(1).max(100).optional(),
  role: RoleKey.optional(),
  status: UserStatus.optional(),
  /** staff: accounts with any role other than patient (the admin's Users & roles page); patient: patient-only accounts. */
  kind: z.enum(["staff", "patient"]).optional(),
});

/** Staff accounts only; patient accounts are created by mobile OTP. `mock` is never accepted from clients. */
export const CreateStaffUser = z
  .object({
    displayName: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/).optional(),
    password: z.string().min(12, "At least 12 characters").max(256),
    roles: z.array(RoleKey).min(1).max(10),
    preferredLocale: Locale.default("te"),
  })
  .strict()
  .refine((u) => u.email || u.username, { message: "email or username is required", path: ["email"] })
  .refine((u) => !u.roles.includes("patient"), { message: "patient accounts are created by mobile OTP", path: ["roles"] });

export const UpdateUser = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    status: UserStatus.optional(),
    unlock: z.literal(true).optional().describe("Clear the lockout and the failed-login counter"),
  })
  .strict()
  .refine((u) => Object.keys(u).length > 0, { message: "nothing to change" });

export const SetUserRoles = z.object({ roles: z.array(RoleKey).max(10) }).strict();

export const RoleInfo = z.object({
  key: RoleKey,
  nameEn: z.string(),
  nameTe: z.string(),
  permissions: z.array(PermissionKeySchema),
});
export const RoleList = z.object({ items: z.array(RoleInfo) });

// ---------------- audit ----------------
export const AuditEntry = z.object({
  id: z.string().describe("Monotonic id (bigint as string)"),
  actorUserId: Id.nullable(),
  actorRole: z.string().nullable(),
  action: z.string(),
  entity: z.string(),
  entityId: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  ip: z.string().nullable(),
  requestId: z.string().nullable(),
  createdAt: IsoDateTime,
});
export const AuditPage = pageOf(AuditEntry);
export const AuditQuery = PageQuery.omit({ sort: true }).extend({
  action: z.string().max(100).optional(),
  entity: z.string().max(100).optional(),
  entityId: z.string().max(100).optional(),
  actorUserId: Id.optional(),
  from: IsoDateTime.optional(),
  to: IsoDateTime.optional(),
});

// ---------------- settings and flags ----------------
const SettingKey = z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/, "dotted lower-case key, e.g. phones.emergency");
export const SettingKeyParam = z.object({ key: SettingKey });
export const AdminSetting = z.object({
  key: z.string(),
  value: z.unknown().describe("Secret values are never returned; see `encrypted`"),
  encrypted: z.boolean(),
  isPublic: z.boolean(),
  updatedAt: IsoDateTime,
});
export const AdminSettingList = z.object({ items: z.array(AdminSetting) });
export const PutSetting = z
  .object({
    value: z.unknown().refine((v) => v !== undefined, "value is required"),
    isPublic: z.boolean().default(false),
    secret: z.boolean().default(false).describe("Store encrypted; never readable again through the API"),
  })
  .strict()
  .refine((s) => !(s.secret && s.isPublic), { message: "a secret cannot be public", path: ["isPublic"] });
export const PublicSettings = z.object({ settings: z.record(z.unknown()) });

export const FeatureFlagInfo = z.object({ key: z.string(), enabled: z.boolean(), description: z.string().nullable(), updatedAt: IsoDateTime });
export const FeatureFlagList = z.object({ items: z.array(FeatureFlagInfo) });
export const FlagKeyParam = z.object({ key: z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/) });
export const PutFlag = z.object({ enabled: z.boolean(), description: z.string().max(500).optional() }).strict();

// ---------------- notifications ----------------
export const Channel = z.enum(["whatsapp", "sms", "email", "push"]);
export const TemplateInfo = z.object({
  id: Id,
  key: z.string(),
  channel: Channel,
  version: z.number().int(),
  te: z.string(),
  en: z.string(),
  active: z.boolean(),
  updatedAt: IsoDateTime,
});
export const TemplateList = z.object({ items: z.array(TemplateInfo) });
export const TemplateParams = z.object({ key: z.string().regex(/^[a-z][a-z0-9_.]{2,80}$/), channel: Channel });
export const PutTemplate = z
  .object({ te: z.string().trim().min(1).max(2000), en: z.string().trim().min(1).max(2000) })
  .strict()
  .describe("Creates a new active version; the old version is kept");

export const MessageInfo = z.object({
  id: Id,
  channel: Channel,
  templateKey: z.string().nullable(),
  toAddress: z.string().describe("Masked"),
  locale: Locale,
  status: z.enum(["queued", "sent", "delivered", "failed", "dead", "suppressed"]),
  attempts: z.number().int(),
  lastError: z.string().nullable(),
  sourceEventId: z.string().nullable(),
  createdAt: IsoDateTime,
  sentAt: IsoDateTime.nullable(),
});
export const MessagePage = pageOf(MessageInfo);
export const MessageQuery = PageQuery.omit({ sort: true }).extend({ status: MessageInfo.shape.status.optional(), channel: Channel.optional() });

// ---------------- dead letters and jobs ----------------
export const DeadLetterInfo = z.object({
  id: Id,
  consumer: z.string(),
  eventId: z.string().nullable(),
  jobName: z.string().nullable(),
  error: z.string(),
  attempts: z.number().int(),
  failedAt: IsoDateTime,
  resolvedAt: IsoDateTime.nullable(),
});
export const DeadLetterPage = pageOf(DeadLetterInfo);
export const DeadLetterQuery = PageQuery.omit({ sort: true }).extend({ open: z.enum(["true", "false"]).optional() });

export const JobStatus = z.object({
  outbox: z.object({ unpublished: z.number().int(), oldestUnpublishedAt: IsoDateTime.nullable() }),
  queues: z.array(
    z.object({ name: z.string(), waiting: z.number().int(), active: z.number().int(), delayed: z.number().int(), failed: z.number().int(), completed: z.number().int() }),
  ),
  deadLettersOpen: z.number().int(),
});

export const IdParam = z.object({ id: Id });
export const MobileParam = z.object({ mobile: IndianMobile });
