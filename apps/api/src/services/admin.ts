import type { FastifyRequest } from "fastify";
import { canUsePortal, PORTAL_KEYS, PRIVILEGED_ROLES, ROLE_PERMISSIONS, type PermissionKey, type RoleKey } from "@nmh/contracts";
import { maskAddress, templateVariables } from "@nmh/notify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { istDateOf, istDayStartUtc } from "../domain/slots.ts";
import { ApiError } from "../errors.ts";
import { afterCursor, afterCursorBigInt, decodeCursor, pageResult } from "../lib/cursor.ts";
import { hashPassword } from "../lib/password.ts";
import { denied } from "../plugins/auth.ts";
import { clearLoginTries } from "./auth.ts";

const userInclude = { roles: { include: { role: { select: { key: true } } } }, totp: { select: { enabledAt: true } } } satisfies Prisma.UserInclude;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

const rolesOf = (u: UserRow) => u.roles.map((r) => r.role.key as RoleKey).sort();
const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toAdminUser(u: UserRow) {
  return {
    id: u.id,
    displayName: u.displayName,
    email: u.email,
    username: u.username,
    mobile: u.mobile ? maskAddress(u.mobile) : null,
    status: u.status,
    roles: rolesOf(u),
    lockedUntil: iso(u.lockedUntil),
    lastLoginAt: iso(u.lastLoginAt),
    totpEnabled: Boolean(u.totp?.enabledAt),
    createdAt: u.createdAt.toISOString(),
  };
}

const userSnapshot = (u: UserRow) => snapshot({ displayName: u.displayName, email: u.email, username: u.username, status: u.status, roles: rolesOf(u), lockedUntil: u.lockedUntil });

/** Only super_admin may touch admin/super_admin accounts or grant those roles. */
async function assertMayManage(deps: Deps, req: FastifyRequest, actor: AuthContext, target: UserRow | null, rolesTouched: readonly RoleKey[]) {
  const privilegedTarget = target ? rolesOf(target).some((r) => PRIVILEGED_ROLES.includes(r)) : false;
  const privilegedChange = rolesTouched.some((r) => PRIVILEGED_ROLES.includes(r));
  if ((privilegedTarget || privilegedChange) && !actor.permissions.has("role.assign.privileged")) {
    throw await denied(deps, req, "privileged_account", "User", target?.id);
  }
}

export async function listUsers(deps: Deps, q: { cursor?: string; limit: number; q?: string; role?: RoleKey; status?: "active" | "disabled"; kind?: "staff" | "patient" }) {
  const c = decodeCursor(q.cursor);
  // staff: holds at least one role other than patient; patient: holds only the patient role.
  const staff: Prisma.UserWhereInput = { roles: { some: { role: { key: { not: "patient" } } } } };
  const where: Prisma.UserWhereInput = {
    AND: [
      afterCursor(c),
      q.kind === "staff" ? staff : q.kind === "patient" ? { NOT: staff } : {},
      q.status ? { status: q.status } : {},
      q.role ? { roles: { some: { role: { key: q.role } } } } : {},
      q.q ? { OR: [{ displayName: { contains: q.q, mode: "insensitive" } }, { email: { contains: q.q, mode: "insensitive" } }, { username: { contains: q.q, mode: "insensitive" } }] } : {},
    ],
  };
  const rows = await deps.db.user.findMany({ where, include: userInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
  const page = pageResult(rows, q.limit);
  return { items: page.rows.map(toAdminUser), nextCursor: page.nextCursor };
}

export async function getUser(deps: Deps, id: string) {
  const u = await deps.db.user.findUnique({ where: { id }, include: userInclude });
  if (!u) throw new ApiError("not_found", "User not found");
  return toAdminUser(u);
}

export async function createStaffUser(
  deps: Deps,
  req: FastifyRequest,
  actor: AuthContext,
  body: { displayName: string; email?: string; username?: string; password: string; roles: RoleKey[]; preferredLocale: "te" | "en" },
) {
  if (!actor.permissions.has("role.assign")) throw await denied(deps, req, "role_assign_required", "User");
  await assertMayManage(deps, req, actor, null, body.roles);
  const passwordHash = await hashPassword(body.password);
  const roleRows = await deps.db.role.findMany({ where: { key: { in: body.roles } }, select: { id: true } });
  try {
    return await deps.db.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          displayName: body.displayName,
          email: body.email ?? null,
          username: body.username ?? null,
          passwordHash,
          preferredLocale: body.preferredLocale,
          roles: { create: roleRows.map((r) => ({ roleId: r.id, grantedById: actor.userId })) },
        },
        include: userInclude,
      });
      await writeAudit(tx, metaOf(req), { action: "user.create", entity: "User", entityId: u.id, after: userSnapshot(u) });
      await emitEvent(tx, "user.created", { type: "User", id: u.id }, { userId: u.id, roles: rolesOf(u) });
      return toAdminUser(u);
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new ApiError("conflict", "That email or username is already used");
    throw e;
  }
}

export async function updateUser(deps: Deps, req: FastifyRequest, actor: AuthContext, id: string, body: { displayName?: string; status?: "active" | "disabled"; unlock?: true }) {
  const before = await deps.db.user.findUnique({ where: { id }, include: userInclude });
  if (!before) throw new ApiError("not_found", "User not found");
  await assertMayManage(deps, req, actor, before, []);
  if (id === actor.userId && body.status === "disabled") throw new ApiError("conflict", "You cannot disable your own account");
  const result = await deps.db.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id },
      data: {
        displayName: body.displayName,
        status: body.status,
        ...(body.unlock ? { lockedUntil: null, failedLoginCount: 0 } : {}),
      },
      include: userInclude,
    });
    if (body.status === "disabled") {
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: deps.now(), revokeReason: "user_disabled" } });
    }
    await writeAudit(tx, metaOf(req), { action: body.unlock ? "user.unlock" : "user.update", entity: "User", entityId: id, before: userSnapshot(before), after: userSnapshot(u) });
    if (body.status && body.status !== before.status) {
      await emitEvent(tx, "user.status_changed", { type: "User", id }, { userId: id, status: body.status });
    }
    return toAdminUser(u);
  });
  // After COMMIT: the brute-force counters of the old lock window and the never-locked window.
  if (body.unlock) await clearLoginTries(deps, id, before.lockedUntil);
  return result;
}

export async function setUserRoles(deps: Deps, req: FastifyRequest, actor: AuthContext, id: string, roles: RoleKey[]) {
  const before = await deps.db.user.findUnique({ where: { id }, include: userInclude });
  if (!before) throw new ApiError("not_found", "User not found");
  const oldRoles = rolesOf(before);
  const next = [...new Set(roles)].sort();
  if (id === actor.userId) throw await denied(deps, req, "own_roles", "User", id);
  if (oldRoles.includes("patient") !== next.includes("patient")) throw new ApiError("conflict", "Patient and staff accounts cannot be converted into each other");
  const touched = [...oldRoles.filter((r) => !next.includes(r)), ...next.filter((r) => !oldRoles.includes(r))];
  await assertMayManage(deps, req, actor, before, touched);
  const roleRows = await deps.db.role.findMany({ where: { key: { in: next } }, select: { id: true, key: true } });
  return deps.db.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId: id, role: { key: { notIn: next } } } });
    await tx.userRole.createMany({ data: roleRows.map((r) => ({ userId: id, roleId: r.id, grantedById: actor.userId })), skipDuplicates: true });
    const u = await tx.user.findUniqueOrThrow({ where: { id }, include: userInclude });
    // Sessions on portals the account may no longer use end now (not just get blocked).
    const allowed = PORTAL_KEYS.filter((p) => canUsePortal(rolesOf(u), p));
    await tx.session.updateMany({ where: { userId: id, revokedAt: null, portal: { notIn: allowed } }, data: { revokedAt: deps.now(), revokeReason: "role_removed" } });
    await writeAudit(tx, metaOf(req), { action: "user.roles.set", entity: "User", entityId: id, before: snapshot({ roles: oldRoles }), after: snapshot({ roles: rolesOf(u) }) });
    await emitEvent(tx, "user.roles_changed", { type: "User", id }, { userId: id, before: oldRoles, after: rolesOf(u) });
    return toAdminUser(u);
  });
}

export async function listRoles(deps: Deps) {
  const roles = await deps.db.role.findMany({ include: { permissions: { include: { permission: { select: { key: true } } } } }, orderBy: { key: "asc" } });
  return {
    items: roles
      .filter((r) => r.key in ROLE_PERMISSIONS)
      .map((r) => ({ key: r.key as RoleKey, nameEn: r.nameEn, nameTe: r.nameTe, permissions: r.permissions.map((p) => p.permission.key as PermissionKey).sort() })),
  };
}

// ------------------------------------------------------------------ audit

type AuditQ = { cursor?: string; limit: number; action?: string; entity?: string; entityId?: string; actorUserId?: string; from?: string; to?: string };

function auditWhere(q: AuditQ): Prisma.AuditLogWhereInput {
  return {
    AND: [
      q.action ? { action: q.action.endsWith("*") ? { startsWith: q.action.slice(0, -1) } : q.action } : {},
      q.entity ? { entity: q.entity } : {},
      q.entityId ? { entityId: q.entityId } : {},
      q.actorUserId ? { actorUserId: q.actorUserId } : {},
      q.from || q.to ? { createdAt: { gte: q.from ? new Date(q.from) : undefined, lte: q.to ? new Date(q.to) : undefined } } : {},
    ],
  };
}

const auditOut = (a: Prisma.AuditLogGetPayload<object>) => ({
  id: a.id.toString(),
  actorUserId: a.actorUserId,
  actorRole: a.actorRole,
  action: a.action,
  entity: a.entity,
  entityId: a.entityId,
  before: a.before ?? null,
  after: a.after ?? null,
  ip: a.ip,
  requestId: a.requestId,
  createdAt: a.createdAt.toISOString(),
});

export async function queryAudit(deps: Deps, q: AuditQ) {
  const c = decodeCursor(q.cursor);
  const rows = await deps.db.auditLog.findMany({ where: { AND: [auditWhere(q), afterCursorBigInt(c)] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
  const page = pageResult(rows, q.limit);
  return { items: page.rows.map(auditOut), nextCursor: page.nextCursor };
}

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function exportAudit(deps: Deps, req: FastifyRequest, q: Omit<AuditQ, "cursor" | "limit">): Promise<string> {
  const rows = await deps.db.auditLog.findMany({ where: auditWhere({ ...q, limit: 0 }), orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 50_000 });
  await writeAudit(deps.db, metaOf(req), { action: "audit.export", entity: "AuditLog", after: snapshot({ filters: q, rows: rows.length }) });
  const header = ["id", "createdAt", "actorUserId", "actorRole", "action", "entity", "entityId", "ip", "requestId", "before", "after"];
  const lines = rows.map((a) => [a.id.toString(), a.createdAt.toISOString(), a.actorUserId, a.actorRole, a.action, a.entity, a.entityId, a.ip, a.requestId, a.before, a.after].map(csvCell).join(","));
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}

// ------------------------------------------------------------------ settings and flags

const settingOut = (s: Prisma.SettingGetPayload<object>) => ({ key: s.key, value: s.encrypted ? null : s.value, encrypted: s.encrypted, isPublic: s.isPublic, updatedAt: s.updatedAt.toISOString() });

export async function listSettings(deps: Deps) {
  const rows = await deps.db.setting.findMany({ orderBy: { key: "asc" } });
  return { items: rows.map(settingOut) };
}

export async function putSetting(deps: Deps, req: FastifyRequest, actor: AuthContext, key: string, body: { value: unknown; isPublic: boolean; secret: boolean }) {
  const before = await deps.db.setting.findUnique({ where: { key } });
  const secret = body.secret || Boolean(before?.encrypted);
  if (secret && !actor.permissions.has("setting.secret.edit")) throw await denied(deps, req, "secret_setting", "Setting", key);
  if (secret && body.isPublic) throw new ApiError("bad_request", "A secret cannot be public");
  const value: Prisma.InputJsonValue = secret ? deps.cipher.encrypt(JSON.stringify(body.value), `setting:${key}`) : (body.value as Prisma.InputJsonValue);
  return deps.db.$transaction(async (tx) => {
    const s = await tx.setting.upsert({
      where: { key },
      create: { key, value, encrypted: secret, keyId: secret ? deps.cipher.keyId : null, isPublic: body.isPublic, updatedById: actor.userId },
      update: { value, encrypted: secret, keyId: secret ? deps.cipher.keyId : null, isPublic: body.isPublic, updatedById: actor.userId },
    });
    // Secret values are never written to the audit log.
    const view = (x: typeof before) => (x ? snapshot({ value: x.encrypted ? "[secret]" : x.value, isPublic: x.isPublic, encrypted: x.encrypted }, ["value", "isPublic", "encrypted"]) : undefined);
    await writeAudit(tx, metaOf(req), { action: "setting.put", entity: "Setting", entityId: key, before: view(before), after: view(s) });
    await emitEvent(tx, "setting.changed", { type: "Setting", id: key }, { key, isPublic: s.isPublic });
    return settingOut(s);
  });
}

/** Server-side read of an encrypted setting (payment/WhatsApp keys). Never exposed by a route. */
export async function readSecretSetting(deps: Deps, key: string): Promise<unknown> {
  const s = await deps.db.setting.findUnique({ where: { key } });
  if (!s) return undefined;
  // Only values stored encrypted (which needs setting.secret.edit) count as secrets: a plaintext
  // value under the same key was written by someone without that permission and is ignored.
  if (!s.encrypted) return undefined;
  return JSON.parse(deps.cipher.decrypt(String(s.value), `setting:${key}`));
}

export async function publicSettings(deps: Deps) {
  const rows = await deps.db.setting.findMany({ where: { isPublic: true, encrypted: false }, orderBy: { key: "asc" } });
  return { settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

export async function listFlags(deps: Deps) {
  const rows = await deps.db.featureFlag.findMany({ orderBy: { key: "asc" } });
  return { items: rows.map((f) => ({ key: f.key, enabled: f.enabled, description: f.description, updatedAt: f.updatedAt.toISOString() })) };
}

export async function putFlag(deps: Deps, req: FastifyRequest, actor: AuthContext, key: string, body: { enabled: boolean; description?: string }) {
  const before = await deps.db.featureFlag.findUnique({ where: { key } });
  return deps.db.$transaction(async (tx) => {
    const f = await tx.featureFlag.upsert({
      where: { key },
      create: { key, enabled: body.enabled, description: body.description ?? null, updatedById: actor.userId },
      update: { enabled: body.enabled, ...(body.description !== undefined ? { description: body.description } : {}), updatedById: actor.userId },
    });
    await writeAudit(tx, metaOf(req), { action: "flag.put", entity: "FeatureFlag", entityId: key, before: before ? snapshot({ enabled: before.enabled }) : undefined, after: snapshot({ enabled: f.enabled }) });
    await emitEvent(tx, "flag.changed", { type: "FeatureFlag", id: key }, { key, enabled: f.enabled });
    return { key: f.key, enabled: f.enabled, description: f.description, updatedAt: f.updatedAt.toISOString() };
  });
}

// ------------------------------------------------------------------ templates and messages

const templateOut = (t: Prisma.NotificationTemplateGetPayload<object>) => ({
  id: t.id,
  key: t.key,
  channel: t.channel,
  version: t.version,
  te: t.te,
  en: t.en,
  active: t.active === true,
  updatedAt: t.updatedAt.toISOString(),
});

export async function listTemplates(deps: Deps) {
  const rows = await deps.db.notificationTemplate.findMany({ where: { active: true }, orderBy: [{ key: "asc" }, { channel: "asc" }] });
  return { items: rows.map(templateOut) };
}

export async function putTemplate(deps: Deps, req: FastifyRequest, key: string, channel: "whatsapp" | "sms" | "email" | "push", body: { te: string; en: string }) {
  const current = await deps.db.notificationTemplate.findFirst({ where: { key, channel, active: true } });
  if (!current) throw new ApiError("not_found", "No such template");
  const want = templateVariables(current.te).sort().join(",");
  for (const [lang, text] of [["te", body.te], ["en", body.en]] as const) {
    if (templateVariables(text).sort().join(",") !== want) {
      throw new ApiError("validation_failed", `The ${lang} text must use exactly these placeholders: ${want || "(none)"}`, { placeholders: want.split(",").filter(Boolean) });
    }
  }
  return deps.db.$transaction(async (tx) => {
    // Conditional: a parallel edit of the same template loses with 409 instead of a 500.
    const n = await tx.notificationTemplate.updateMany({ where: { id: current.id, active: true }, data: { active: null } });
    if (n.count !== 1) throw new ApiError("conflict", "The template was changed by someone else; reload and try again");
    const t = await tx.notificationTemplate.create({
      data: { key, channel, version: current.version + 1, te: body.te, en: body.en, active: true, providerTemplateId: current.providerTemplateId },
    });
    await writeAudit(tx, metaOf(req), { action: "notification.template.put", entity: "NotificationTemplate", entityId: t.id, before: snapshot({ version: current.version, te: current.te, en: current.en }), after: snapshot({ version: t.version, te: t.te, en: t.en }) });
    await emitEvent(tx, "notification.template.changed", { type: "NotificationTemplate", id: t.id }, { key, channel, version: t.version });
    return templateOut(t);
  });
}

export async function listMessages(deps: Deps, q: { cursor?: string; limit: number; status?: Prisma.MessageWhereInput["status"]; channel?: "whatsapp" | "sms" | "email" | "push" }) {
  const c = decodeCursor(q.cursor);
  const rows = await deps.db.message.findMany({
    where: { AND: [afterCursor(c), q.status ? { status: q.status } : {}, q.channel ? { channel: q.channel } : {}] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: q.limit + 1,
  });
  const page = pageResult(rows, q.limit);
  return {
    items: page.rows.map((m) => ({
      id: m.id,
      channel: m.channel,
      templateKey: m.templateKey,
      toAddress: maskAddress(m.toAddress),
      locale: m.locale,
      status: m.status,
      attempts: m.attempts,
      lastError: m.lastError,
      sourceEventId: m.sourceEventId,
      createdAt: m.createdAt.toISOString(),
      sentAt: iso(m.sentAt),
    })),
    nextCursor: page.nextCursor,
  };
}

// ------------------------------------------------------------------ dead letters

export async function listDeadLetters(deps: Deps, q: { cursor?: string; limit: number; open?: "true" | "false" }) {
  const c = decodeCursor(q.cursor);
  const rows = await deps.db.deadLetter.findMany({
    where: { AND: [c ? { OR: [{ failedAt: { lt: c.createdAt } }, { failedAt: c.createdAt, id: { lt: c.id } }] } : {}, q.open === "true" ? { resolvedAt: null } : q.open === "false" ? { resolvedAt: { not: null } } : {}] },
    orderBy: [{ failedAt: "desc" }, { id: "desc" }],
    take: q.limit + 1,
  });
  const page = pageResult(rows.map((r) => ({ ...r, createdAt: r.failedAt })), q.limit);
  return {
    items: page.rows.map((d) => ({ id: d.id, consumer: d.consumer, eventId: d.eventId, jobName: d.jobName, error: d.error.slice(0, 2000), attempts: d.attempts, failedAt: d.failedAt.toISOString(), resolvedAt: iso(d.resolvedAt) })),
    nextCursor: page.nextCursor,
  };
}

export async function resolveDeadLetter(deps: Deps, req: FastifyRequest, actor: AuthContext, id: string, action: "resolve" | "retry", retry?: (d: Prisma.DeadLetterGetPayload<object>) => Promise<void>) {
  const d = await deps.db.deadLetter.findUnique({ where: { id } });
  if (!d) throw new ApiError("not_found", "Dead letter not found");
  if (d.resolvedAt) throw new ApiError("conflict", "Already resolved");
  // Claim first (conditional), then act: a parallel retry/resolve cannot run the job twice.
  const claimed = await deps.db.deadLetter.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: deps.now(), resolvedById: actor.userId } });
  if (claimed.count !== 1) throw new ApiError("conflict", "Already resolved");
  if (action === "retry") {
    try {
      if (!retry) throw new ApiError("not_ready", "Retry is not available");
      await retry(d);
    } catch (e) {
      await deps.db.deadLetter.update({ where: { id }, data: { resolvedAt: null, resolvedById: null } });
      throw e;
    }
  }
  await writeAudit(deps.db, metaOf(req), { action: `deadletter.${action}`, entity: "DeadLetter", entityId: id, after: snapshot({ consumer: d.consumer, eventId: d.eventId, jobName: d.jobName }) });  return { ok: true as const };
}


// ------------------------------------------------------------ admin portal badges

/**
 * Counts behind the admin sidebar's red badges: things that need someone's action. Each count is
 * returned only if the user may open that section (any of the listed permissions); others are left out.
 */
const BADGES: { key: string; perms: PermissionKey[]; count: (deps: Deps) => Promise<number> }[] = [
  {
    key: "appointments",
    perms: ["appointment.read"],
    count: (deps) => {
      const start = istDayStartUtc(istDateOf(deps.now()));
      return deps.db.appointment.count({ where: { status: "booked", slotStart: { gte: start, lt: new Date(start.getTime() + 86_400_000) } } });
    },
  },
  { key: "testOrders", perms: ["bill.read", "lab.sample.collect"], count: (deps) => deps.db.storeOrder.count({ where: { status: "awaiting_payment" } }) },
  { key: "reports", perms: ["labreport.read"], count: (deps) => deps.db.labOrder.count({ where: { status: "result_entered" } }) },
  { key: "callbacks", perms: ["callback.manage", "callback.read"], count: (deps) => deps.db.callbackRequest.count({ where: { status: "received" } }) },
  { key: "ambulance", perms: ["ambulance.manage", "ambulance.read"], count: (deps) => deps.db.ambulanceRequest.count({ where: { status: { in: ["received", "dispatched", "arrived"] } } }) },
  { key: "feedback", perms: ["feedback.read", "complaint.manage"], count: (deps) => deps.db.complaint.count({ where: { status: { in: ["open", "in_progress"] } } }) },
];

export async function badges(deps: Deps, auth: AuthContext): Promise<Record<string, number>> {
  const mine = BADGES.filter((b) => b.perms.some((p) => auth.permissions.has(p)));
  const counts = await Promise.all(mine.map((b) => b.count(deps)));
  return Object.fromEntries(mine.map((b, i) => [b.key, counts[i]!]));
}