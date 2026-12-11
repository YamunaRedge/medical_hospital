/**
 * Idempotent boot-time sync: the RBAC catalogue in @nmh/contracts is the source of truth, and
 * the Role / Permission / RolePermission tables are made to match it exactly (extra grants
 * are removed). Default message templates are created when a key/channel has none.
 */
import { PERMISSION_KEYS, PERMISSIONS, ROLE_KEYS, ROLE_NAMES, ROLE_PERMISSIONS } from "@nmh/contracts";
import type { PrismaClient } from "@nmh/db";
import { DEFAULT_TEMPLATES } from "./templates.ts";

export async function syncRbac(db: PrismaClient): Promise<{ roles: number; permissions: number; grants: number }> {
  return db.$transaction(async (tx) => {
    // Serialise concurrent boots (API + worker + tests) on one advisory lock.
    await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(42001)`);
    for (const key of PERMISSION_KEYS) {
      await tx.permission.upsert({ where: { key }, create: { key, description: PERMISSIONS[key] }, update: { description: PERMISSIONS[key] } });
    }
    for (const key of ROLE_KEYS) {
      await tx.role.upsert({ where: { key }, create: { key, nameEn: ROLE_NAMES[key].en, nameTe: ROLE_NAMES[key].te }, update: { nameEn: ROLE_NAMES[key].en, nameTe: ROLE_NAMES[key].te } });
    }
    const roles = await tx.role.findMany({ where: { key: { in: [...ROLE_KEYS] } }, select: { id: true, key: true } });
    const perms = await tx.permission.findMany({ select: { id: true, key: true } });
    const permId = new Map(perms.map((p) => [p.key, p.id]));
    let grants = 0;
    for (const r of roles) {
      const want = new Set(ROLE_PERMISSIONS[r.key as keyof typeof ROLE_PERMISSIONS].map((k) => permId.get(k)!));
      await tx.rolePermission.deleteMany({ where: { roleId: r.id, permissionId: { notIn: [...want] } } });
      const c = await tx.rolePermission.createMany({ data: [...want].map((permissionId) => ({ roleId: r.id, permissionId })), skipDuplicates: true });
      grants += c.count;
    }
    // Permissions removed from the catalogue lose all grants (rows are kept for history).
    await tx.rolePermission.deleteMany({ where: { permission: { key: { notIn: [...PERMISSION_KEYS] } } } });
    return { roles: roles.length, permissions: PERMISSION_KEYS.length, grants };
  });
}

export async function ensureTemplates(db: PrismaClient): Promise<number> {
  let created = 0;
  for (const t of DEFAULT_TEMPLATES) {
    const exists = await db.notificationTemplate.findFirst({ where: { key: t.key, channel: t.channel }, select: { id: true } });
    if (exists) continue;
    await db.notificationTemplate
      .create({ data: { key: t.key, channel: t.channel, version: 1, te: t.te, en: t.en, active: true } })
      .then(() => created++)
      .catch((e: { code?: string }) => {
        if (e.code !== "P2002") throw e; // a parallel boot created it
      });
  }
  return created;
}
