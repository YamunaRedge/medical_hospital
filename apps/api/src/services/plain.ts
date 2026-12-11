/**
 * Plain (non-versioned) admin CRUD: categories, doctor schedules and leave, holidays, media
 * assets and search synonyms. Operational data, so changes are live at once; every write is
 * audited, emits events where other modules react, and invalidates the public cache tags.
 */
import type { FastifyRequest } from "fastify";
import type { PermissionKey, PlainType } from "@nmh/contracts";
import type { Prisma, PrismaClient } from "@nmh/db";
import { emitEvent, metaOf, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { CACHE_TAGS, type PublicCache } from "../lib/cache.ts";
import { denied } from "../plugins/auth.ts";
import { mapDbError } from "./catalog.ts";

type Tx = Prisma.TransactionClient;
type Data = Record<string, unknown>;

interface Delegate {
  findUnique(a: { where: { id: string } }): Promise<Data | null>;
  findMany(a: object): Promise<Data[]>;
  create(a: { data: Data }): Promise<Data>;
  update(a: { where: { id: string }; data: Data }): Promise<Data>;
  delete(a: { where: { id: string } }): Promise<Data>;
}

interface PlainDef {
  entity: string;
  delegate: (db: Tx | PrismaClient) => Delegate;
  permission: PermissionKey;
  dateFields: string[];
  /** YYYY-MM-DD columns (@db.Date). */
  dayFields: string[];
  orderBy: object;
  validate?: (deps: Deps, data: Data) => Promise<void>;
}

const dd = (fn: (db: Tx | PrismaClient) => unknown) => fn as (db: Tx | PrismaClient) => Delegate;

export const PLAIN_DEFS: Record<PlainType, PlainDef> = {
  "service-categories": { entity: "ServiceCategory", delegate: dd((db) => db.serviceCategory), permission: "catalog.edit", dateFields: [], dayFields: [], orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] },
  "lab-categories": { entity: "LabCategory", delegate: dd((db) => db.labCategory), permission: "catalog.edit", dateFields: [], dayFields: [], orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] },
  schedules: { entity: "DoctorSchedule", delegate: dd((db) => db.doctorSchedule), permission: "catalog.edit", dateFields: [], dayFields: ["validFrom", "validTo"], orderBy: [{ doctorId: "asc" }, { weekday: "asc" }, { startMinute: "asc" }] },
  leaves: { entity: "DoctorLeave", delegate: dd((db) => db.doctorLeave), permission: "catalog.edit", dateFields: ["startsAt", "endsAt"], dayFields: [], orderBy: [{ startsAt: "desc" }] },
  holidays: { entity: "Holiday", delegate: dd((db) => db.holiday), permission: "catalog.edit", dateFields: [], dayFields: ["date"], orderBy: [{ date: "asc" }] },
  media: {
    entity: "MediaAsset",
    delegate: dd((db) => db.mediaAsset),
    permission: "content.edit",
    dateFields: [],
    dayFields: [],
    orderBy: [{ createdAt: "desc" }],
    validate: async (deps, data) => {
      const f = await deps.db.fileObject.findUnique({ where: { id: String(data.fileId) } });
      if (!f || f.purpose !== "media" || !f.uploadedAt || f.deletedAt || f.avStatus === "infected") throw new ApiError("validation_failed", "fileId must be a completed media upload");
    },
  },
  synonyms: { entity: "SearchSynonym", delegate: dd((db) => db.searchSynonym), permission: "catalog.edit", dateFields: [], dayFields: [], orderBy: [{ term: "asc" }] },
};

function toColumns(def: PlainDef, data: Data): Data {
  const out: Data = { ...data };
  for (const k of def.dateFields) if (typeof out[k] === "string") out[k] = new Date(out[k] as string);
  for (const k of def.dayFields) if (typeof out[k] === "string") out[k] = new Date(`${out[k] as string}T00:00:00Z`);
  return out;
}

export function plainOut(def: PlainDef, row: Data): Data {
  const out: Data = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "mock") continue;
    out[k] = v instanceof Date ? (def.dayFields.includes(k) ? v.toISOString().slice(0, 10) : v.toISOString()) : v;
  }
  return out;
}

const json = (d: Data) => JSON.parse(JSON.stringify(d)) as Prisma.InputJsonValue;

export class PlainService {
  constructor(
    private readonly deps: Deps,
    private readonly cache: PublicCache,
  ) {}

  private async guard(def: PlainDef, req: FastifyRequest, auth: AuthContext) {
    if (!auth.permissions.has(def.permission)) throw await denied(this.deps, req, `missing ${def.permission}`, def.entity);
  }

  private async invalidate(def: PlainDef) {
    await this.cache.invalidate(CACHE_TAGS[def.entity] ?? []).catch(() => undefined);
  }

  async list(def: PlainDef, filter: Data = {}) {
    if (def.entity === "MediaAsset") return this.listMedia(def, filter);
    const rows = await def.delegate(this.deps.db).findMany({ where: filter, orderBy: def.orderBy, take: 1000 });
    return { items: rows.map((r) => plainOut(def, r)) };
  }

  /** Media assets with the image URL the admin shows as a thumbnail (null until the upload is usable). */
  private async listMedia(def: PlainDef, filter: Data) {
    const rows = await this.deps.db.mediaAsset.findMany({ where: filter, orderBy: { createdAt: "desc" }, take: 1000, include: { file: true } });
    return { items: rows.map(({ file, ...r }) => ({ ...plainOut(def, r), url: this.mediaUrl(file) })) };
  }

  private mediaUrl(file: { bucket: string; key: string; uploadedAt: Date | null; deletedAt: Date | null; avStatus: string }): string | null {
    const usable = file.uploadedAt && !file.deletedAt && file.avStatus !== "infected" && file.bucket === this.deps.storage.bucketFor("public");
    if (!usable) return null;
    return `${this.deps.storage.opts.endpoint.replace(/\/$/, "")}/${file.bucket}/${file.key.split("/").map(encodeURIComponent).join("/")}`;
  }

  /** The created/updated media row with its URL (the admin shows it at once). */
  private async withUrl(def: PlainDef, row: Data): Promise<Data> {
    if (def.entity !== "MediaAsset") return plainOut(def, row);
    const file = await this.deps.db.fileObject.findUnique({ where: { id: String(row.fileId) } });
    return { ...plainOut(def, row), url: file ? this.mediaUrl(file) : null };
  }

  async create(type: PlainType, req: FastifyRequest, auth: AuthContext, data: Data) {
    const def = PLAIN_DEFS[type];
    await this.guard(def, req, auth);
    await def.validate?.(this.deps, data);
    try {
      const row = await this.deps.db.$transaction(async (tx) => {
        const r = await def.delegate(tx).create({ data: { ...toColumns(def, data), ...(type === "leaves" ? { createdById: auth.userId } : {}) } });
        await writeAudit(tx, metaOf(req), { action: `catalog.${type}.create`, entity: def.entity, entityId: String(r.id), after: json(plainOut(def, r)) });
        if (type === "leaves") {
          // Bookings inside the leave are flagged for reception to rebook (they are not cancelled silently).
          const affected = await tx.appointment.updateMany({
            where: { doctorId: String(r.doctorId), status: "booked", slotStart: { lt: r.endsAt as Date }, slotEnd: { gt: r.startsAt as Date } },
            data: { leaveFlaggedAt: this.deps.now() },
          });
          await emitEvent(tx, "doctor.leave.created", { type: "Doctor", id: String(r.doctorId) }, { leaveId: String(r.id), doctorId: String(r.doctorId), startsAt: (r.startsAt as Date).toISOString(), endsAt: (r.endsAt as Date).toISOString(), affectedAppointments: affected.count });
        }
        return r;
      });
      await this.invalidate(def);
      return this.withUrl(def, row);
    } catch (e) {
      throw mapDbError(e);
    }
  }

  async update(type: PlainType, req: FastifyRequest, auth: AuthContext, id: string, data: Data) {
    const def = PLAIN_DEFS[type];
    await this.guard(def, req, auth);
    const before = await def.delegate(this.deps.db).findUnique({ where: { id } });
    if (!before) throw new ApiError("not_found", `${def.entity} not found`);
    await def.validate?.(this.deps, data);
    try {
      const row = await this.deps.db.$transaction(async (tx) => {
        const r = await def.delegate(tx).update({ where: { id }, data: toColumns(def, data) });
        await writeAudit(tx, metaOf(req), { action: `catalog.${type}.update`, entity: def.entity, entityId: id, before: json(plainOut(def, before)), after: json(plainOut(def, r)) });
        if (type === "leaves") {
          // A changed leave flags the bookings inside its new times too (as creating one does).
          const affected = await tx.appointment.updateMany({
            where: { doctorId: String(r.doctorId), status: "booked", leaveFlaggedAt: null, slotStart: { lt: r.endsAt as Date }, slotEnd: { gt: r.startsAt as Date } },
            data: { leaveFlaggedAt: this.deps.now() },
          });
          await emitEvent(tx, "doctor.leave.created", { type: "Doctor", id: String(r.doctorId) }, { leaveId: String(r.id), doctorId: String(r.doctorId), startsAt: (r.startsAt as Date).toISOString(), endsAt: (r.endsAt as Date).toISOString(), affectedAppointments: affected.count });
        }
        return r;
      });
      await this.invalidate(def);
      return plainOut(def, row);
    } catch (e) {
      throw mapDbError(e);
    }
  }

  async remove(type: PlainType, req: FastifyRequest, auth: AuthContext, id: string) {
    const def = PLAIN_DEFS[type];
    await this.guard(def, req, auth);
    const before = await def.delegate(this.deps.db).findUnique({ where: { id } });
    if (!before) throw new ApiError("not_found", `${def.entity} not found`);
    try {
      await this.deps.db.$transaction(async (tx) => {
        await def.delegate(tx).delete({ where: { id } });
        await writeAudit(tx, metaOf(req), { action: `catalog.${type}.delete`, entity: def.entity, entityId: id, before: json(plainOut(def, before)) });
      });
    } catch (e) {
      if ((e as { code?: string }).code === "P2003") throw new ApiError("conflict", "This item is still in use");
      throw mapDbError(e);
    }
    await this.invalidate(def);
    return { ok: true as const };
  }
}
