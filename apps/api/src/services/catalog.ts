/**
 * Versioned catalog (draft -> publish -> rollback) for the 13 content types.
 *
 * Rule: the entity ROW holds only what the public may see. Edits are ContentVersion drafts (a
 * full snapshot of the editable fields, relations included) and are invisible to every public
 * endpoint until published. A brand-new entity's row starts with status "draft" (also invisible).
 *   publish   applies the newest draft to the row (+ relations), marks it published, supersedes
 *             the previous published version
 *   rollback  re-publishes an earlier version's snapshot as a NEW version (history is never
 *             rewritten)
 *   archive   hides the entity publicly
 * Every write: audit row (before/after) + outbox event in one transaction; after COMMIT the
 * public cache tags of the type are invalidated synchronously.
 */
import type { FastifyRequest } from "fastify";
import { VERSIONED_TYPES, type PermissionKey, type VersionedType } from "@nmh/contracts";
import type { Prisma, PrismaClient } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { CACHE_TAGS, type PublicCache } from "../lib/cache.ts";
import { randomToken } from "../lib/crypto.ts";
import { afterCursor, decodeCursor, pageResult } from "../lib/cursor.ts";
import { denied } from "../plugins/auth.ts";

type Tx = Prisma.TransactionClient;
type Data = Record<string, unknown>;

/** The subset of a Prisma model delegate this engine uses. */
interface Delegate {
  findUnique(a: { where: { id: string } }): Promise<Data | null>;
  findMany(a: object): Promise<Data[]>;
  create(a: { data: Data }): Promise<Data>;
  update(a: { where: { id: string }; data: Data }): Promise<Data>;
}

interface Relations {
  keys: string[];
  read(tx: Tx | PrismaClient, id: string): Promise<Data>;
  write(tx: Tx, id: string, data: Data): Promise<void>;
}

interface TypeDef {
  path: VersionedType;
  entity: string;
  delegate: (db: Tx | PrismaClient) => Delegate;
  permission: PermissionKey;
  priceFields: string[];
  dateFields: string[];
  relations?: Relations;
  title: (d: Data) => string;
}

const nameTitle = (d: Data) => String(d.nameEn ?? d.titleEn ?? d.questionEn ?? d.key ?? d.captionEn ?? d.id ?? "");

const doctorRelations: Relations = {
  keys: ["departmentIds", "primaryDepartmentId"],
  async read(tx, id) {
    const rows = await tx.doctorDepartment.findMany({ where: { doctorId: id } });
    return { departmentIds: rows.map((r) => r.departmentId).sort(), primaryDepartmentId: rows.find((r) => r.isPrimary)?.departmentId ?? null };
  },
  async write(tx, id, d) {
    const ids = [...new Set(d.departmentIds as string[])];
    const primary = d.primaryDepartmentId as string;
    if (!ids.includes(primary)) throw new ApiError("validation_failed", "primaryDepartmentId must be one of departmentIds");
    await tx.doctorDepartment.deleteMany({ where: { doctorId: id } });
    await tx.doctorDepartment.createMany({ data: ids.map((departmentId) => ({ doctorId: id, departmentId, isPrimary: departmentId === primary ? true : null })) });
  },
};

const serviceRelations: Relations = {
  keys: ["doctorIds", "labTestIds"],
  async read(tx, id) {
    const [d, t] = await Promise.all([tx.serviceDoctor.findMany({ where: { serviceId: id } }), tx.serviceLabTest.findMany({ where: { serviceId: id } })]);
    return { doctorIds: d.map((r) => r.doctorId).sort(), labTestIds: t.map((r) => r.labTestId).sort() };
  },
  async write(tx, id, d) {
    await tx.serviceDoctor.deleteMany({ where: { serviceId: id } });
    await tx.serviceLabTest.deleteMany({ where: { serviceId: id } });
    await tx.serviceDoctor.createMany({ data: [...new Set(d.doctorIds as string[])].map((doctorId) => ({ serviceId: id, doctorId })) });
    await tx.serviceLabTest.createMany({ data: [...new Set(d.labTestIds as string[])].map((labTestId) => ({ serviceId: id, labTestId })) });
  },
};

const packageRelations: Relations = {
  keys: ["items", "departmentIds"],
  async read(tx, id) {
    const [items, deps] = await Promise.all([tx.packageItem.findMany({ where: { packageId: id }, orderBy: { sortOrder: "asc" } }), tx.packageDepartment.findMany({ where: { packageId: id } })]);
    return {
      items: items.map((i) => ({ labTestId: i.labTestId, groupTe: i.groupTe, groupEn: i.groupEn, labelTe: i.labelTe, labelEn: i.labelEn, sortOrder: i.sortOrder })),
      departmentIds: deps.map((r) => r.departmentId).sort(),
    };
  },
  async write(tx, id, d) {
    await tx.packageItem.deleteMany({ where: { packageId: id } });
    await tx.packageDepartment.deleteMany({ where: { packageId: id } });
    await tx.packageItem.createMany({ data: (d.items as Data[]).map((i) => ({ ...i, packageId: id })) as Prisma.PackageItemCreateManyInput[] });
    await tx.packageDepartment.createMany({ data: [...new Set(d.departmentIds as string[])].map((departmentId) => ({ packageId: id, departmentId })) });
  },
};

const d = (fn: (db: Tx | PrismaClient) => unknown) => fn as (db: Tx | PrismaClient) => Delegate;

export const TYPE_DEFS: Record<VersionedType, TypeDef> = {
  departments: { path: "departments", entity: "Department", delegate: d((db) => db.department), permission: "catalog.edit", priceFields: [], dateFields: [], title: nameTitle },
  doctors: { path: "doctors", entity: "Doctor", delegate: d((db) => db.doctor), permission: "catalog.edit", priceFields: ["consultationFeePaise"], dateFields: [], relations: doctorRelations, title: nameTitle },
  services: { path: "services", entity: "Service", delegate: d((db) => db.service), permission: "catalog.edit", priceFields: ["priceMinPaise", "priceMaxPaise"], dateFields: [], relations: serviceRelations, title: nameTitle },
  packages: { path: "packages", entity: "Package", delegate: d((db) => db.package), permission: "catalog.edit", priceFields: ["pricePaise", "mrpPaise"], dateFields: [], relations: packageRelations, title: nameTitle },
  "lab-tests": { path: "lab-tests", entity: "LabTest", delegate: d((db) => db.labTest), permission: "catalog.edit", priceFields: ["pricePaise"], dateFields: [], title: nameTitle },
  schemes: { path: "schemes", entity: "Scheme", delegate: d((db) => db.scheme), permission: "catalog.edit", priceFields: [], dateFields: [], title: nameTitle },
  insurers: { path: "insurers", entity: "Insurer", delegate: d((db) => db.insurer), permission: "catalog.edit", priceFields: [], dateFields: [], title: nameTitle },
  faqs: { path: "faqs", entity: "Faq", delegate: d((db) => db.faq), permission: "content.edit", priceFields: [], dateFields: [], title: nameTitle },
  banners: { path: "banners", entity: "Banner", delegate: d((db) => db.banner), permission: "content.edit", priceFields: [], dateFields: ["startsAt", "endsAt"], title: nameTitle },
  gallery: { path: "gallery", entity: "GalleryItem", delegate: d((db) => db.galleryItem), permission: "content.edit", priceFields: [], dateFields: [], title: nameTitle },
  camps: { path: "camps", entity: "Camp", delegate: d((db) => db.camp), permission: "content.edit", priceFields: [], dateFields: ["startsAt", "endsAt"], title: nameTitle },
  jobs: { path: "jobs", entity: "Job", delegate: d((db) => db.job), permission: "content.edit", priceFields: [], dateFields: ["closesAt"], title: nameTitle },
  "content-blocks": { path: "content-blocks", entity: "ContentBlock", delegate: d((db) => db.contentBlock), permission: "content.edit", priceFields: [], dateFields: [], title: nameTitle },
};

function editableKeys(def: TypeDef): string[] {
  const input = VERSIONED_TYPES[def.path].input as unknown as { _def: { schema: { shape: Record<string, unknown> } } };
  return Object.keys(input._def.schema.shape);
}

/** Snapshot data -> row columns (relations stripped, ISO strings -> Date, undefined -> null). */
function toColumns(def: TypeDef, data: Data): Data {
  const out: Data = {};
  for (const k of editableKeys(def)) {
    if (def.relations?.keys.includes(k)) continue;
    let v = data[k];
    if (v === undefined) v = null;
    if (def.dateFields.includes(k) && typeof v === "string") v = new Date(v);
    out[k] = v;
  }
  return out;
}

/** Row (+ relations) -> snapshot shape (Dates -> ISO). */
async function liveOf(def: TypeDef, db: Tx | PrismaClient, row: Data): Promise<Data> {
  const out: Data = {};
  for (const k of editableKeys(def)) {
    if (def.relations?.keys.includes(k)) continue;
    const v = row[k];
    out[k] = v instanceof Date ? v.toISOString() : (v ?? null);
  }
  if (def.relations) Object.assign(out, await def.relations.read(db, String(row.id)));
  return out;
}

const json = (d: Data) => JSON.parse(JSON.stringify(d)) as Prisma.InputJsonValue;

/**
 * The price a change is measured against: the live value, or, for an item that was never live, the
 * contract's default (a new doctor's fee defaults to 0, which is not a price change).
 */
function priceBase(def: TypeDef, field: string, live: Data | null): unknown {
  if (live) return live[field] ?? null;
  const input = VERSIONED_TYPES[def.path].input as unknown as { _def: { schema: { shape: Record<string, { _def: { typeName?: string; defaultValue?: () => unknown } }> } } };
  const f = input._def.schema.shape[field];
  return f?._def.typeName === "ZodDefault" && f._def.defaultValue ? f._def.defaultValue() : null;
}

/** The row is (or was) public: published now, or hidden after having been published. */
const wasLive = (row: Data) => row.status === "published" || (row.status === "archived" && row.publishedAt instanceof Date);

export class CatalogService {
  constructor(
    private readonly deps: Deps,
    private readonly cache: PublicCache,
  ) {}

  private async assertMayEdit(req: FastifyRequest, auth: AuthContext, def: TypeDef, next: Data, current: Data | null) {
    if (!auth.permissions.has(def.permission)) throw await denied(this.deps, req, `missing ${def.permission}`, def.entity);
    const priceChanged = def.priceFields.some((f) => (next[f] ?? null) !== priceBase(def, f, current));
    if (priceChanged && !auth.permissions.has("price.edit")) throw await denied(this.deps, req, "missing price.edit", def.entity);
  }

  /** Whatever goes live (draft on publish, an old snapshot on rollback) may only change prices with price.edit. */
  private async assertPriceAllowed(req: FastifyRequest, auth: AuthContext, def: TypeDef, next: Data, live: Data | null) {
    const changed = def.priceFields.some((f) => (next[f] ?? null) !== priceBase(def, f, live));
    if (changed && !auth.permissions.has("price.edit")) throw await denied(this.deps, req, "missing price.edit", def.entity);
  }

  private async invalidate(def: TypeDef): Promise<string[]> {
    const tags = [...(CACHE_TAGS[def.entity] ?? [])];
    await this.cache.invalidate(tags).catch(() => undefined);
    return tags;
  }

  async list(def: TypeDef, q: { cursor?: string; limit: number; status?: "draft" | "published" | "archived" }) {
    const c = decodeCursor(q.cursor);
    const where = { AND: [afterCursor(c), q.status ? { status: q.status } : {}] };
    const rows = (await def.delegate(this.deps.db).findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 })) as (Data & { id: string; createdAt: Date })[];
    const page = pageResult(rows, q.limit);
    const drafts = await this.deps.db.contentVersion.findMany({ where: { entityType: def.entity, entityId: { in: page.rows.map((r) => r.id) }, status: "draft" }, select: { entityId: true } });
    const withDraft = new Set(drafts.map((x) => x.entityId));
    return {
      items: page.rows.map((r) => ({
        id: r.id,
        status: r.status as "draft" | "published" | "archived",
        title: def.title(r),
        hasDraft: withDraft.has(r.id),
        publishedAt: r.publishedAt instanceof Date ? r.publishedAt.toISOString() : null,
        updatedAt: (r.updatedAt instanceof Date ? r.updatedAt : r.createdAt).toISOString(),
      })),
      nextCursor: page.nextCursor,
    };
  }

  /** withPreview: only editors and publishers get the draft's public preview link (not read-only viewers). */
  async get(def: TypeDef, id: string, withPreview = true) {
    const row = await def.delegate(this.deps.db).findUnique({ where: { id } });
    if (!row) throw new ApiError("not_found", `${def.entity} not found`);
    const versions = await this.deps.db.contentVersion.findMany({ where: { entityType: def.entity, entityId: id }, orderBy: { version: "desc" } });
    const draft = versions.find((v) => v.status === "draft");
    // Rows loaded without the editor (seed, import) have no history but are live all the same.
    const everPublished = versions.some((v) => v.status !== "draft") || wasLive(row);
    return {
      id,
      status: row.status as "draft" | "published" | "archived",
      publishedAt: row.publishedAt instanceof Date ? row.publishedAt.toISOString() : null,
      live: everPublished ? await liveOf(def, this.deps.db, row) : null,
      draft: draft ? { version: draft.version, data: draft.data as Data, previewToken: withPreview ? (draft.previewToken ?? "") : "" } : null,
      versions: versions.map((v) => ({
        version: v.version,
        status: v.status,
        createdAt: v.createdAt.toISOString(),
        createdById: v.createdById,
        publishedAt: v.publishedAt?.toISOString() ?? null,
      })),
    };
  }

  async create(def: TypeDef, req: FastifyRequest, auth: AuthContext, data: Data) {
    await this.assertMayEdit(req, auth, def, data, null);
    try {
      const id = await this.deps.db.$transaction(async (tx) => {
        const row = await def.delegate(tx).create({ data: { ...toColumns(def, data), status: "draft" } });
        const id = String(row.id);
        if (def.relations) await def.relations.write(tx, id, data);
        await tx.contentVersion.create({ data: { entityType: def.entity, entityId: id, version: 1, data: json(data), status: "draft", previewToken: randomToken(24), createdById: auth.userId } });
        await writeAudit(tx, metaOf(req), { action: `catalog.${def.path}.create`, entity: def.entity, entityId: id, after: json(data) });
        return id;
      });
      return this.get(def, id);
    } catch (e) {
      throw mapDbError(e);
    }
  }

  async saveDraft(def: TypeDef, req: FastifyRequest, auth: AuthContext, id: string, data: Data) {
    const row = await def.delegate(this.deps.db).findUnique({ where: { id } });
    if (!row) throw new ApiError("not_found", `${def.entity} not found`);
    const live = await liveOf(def, this.deps.db, row);
    await this.assertMayEdit(req, auth, def, data, live);
    await this.deps.db.$transaction(async (tx) => {
      // One open draft per entity: update it, or start the next version number.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cv:${def.entity}:${id}`}))`;
      const draft = await tx.contentVersion.findFirst({ where: { entityType: def.entity, entityId: id, status: "draft" } });
      let last = await tx.contentVersion.findFirst({ where: { entityType: def.entity, entityId: id }, orderBy: { version: "desc" } });
      const history = await tx.contentVersion.count({ where: { entityType: def.entity, entityId: id, status: { in: ["published", "superseded"] } } });
      if (!history && wasLive(row)) {
        // First edit of a row that went live without the editor: keep what the public sees as the
        // baseline version, so this edit can be undone with a rollback like any other.
        last = await tx.contentVersion.create({
          data: { entityType: def.entity, entityId: id, version: (last?.version ?? 0) + 1, data: json(live), status: row.status === "published" ? "published" : "superseded", publishedAt: (row.publishedAt as Date | null) ?? this.deps.now(), createdById: null },
        });
        await writeAudit(tx, metaOf(req), { action: `catalog.${def.path}.baseline`, entity: def.entity, entityId: id, after: json({ version: last.version, ...live }) });
      }
      if (draft) await tx.contentVersion.update({ where: { id: draft.id }, data: { data: json(data), createdById: auth.userId } });
      else await tx.contentVersion.create({ data: { entityType: def.entity, entityId: id, version: (last?.version ?? 0) + 1, data: json(data), status: "draft", previewToken: randomToken(24), createdById: auth.userId } });
      await writeAudit(tx, metaOf(req), { action: `catalog.${def.path}.draft`, entity: def.entity, entityId: id, before: draft ? json(draft.data as Data) : json(live), after: json(data) });
    });
    return this.get(def, id);
  }

  private async applyVersion(tx: Tx, def: TypeDef, id: string, data: Data): Promise<void> {
    await def.delegate(tx).update({ where: { id }, data: { ...toColumns(def, data), status: "published", publishedAt: this.deps.now() } });
    if (def.relations) await def.relations.write(tx, id, data);
  }

  async publish(def: TypeDef, req: FastifyRequest, auth: AuthContext, id: string) {
    const row = await def.delegate(this.deps.db).findUnique({ where: { id } });
    if (!row) throw new ApiError("not_found", `${def.entity} not found`);
    const before = row.status === "published" ? await liveOf(def, this.deps.db, row) : null;
    const everLive = (await this.deps.db.contentVersion.count({ where: { entityType: def.entity, entityId: id, status: { in: ["published", "superseded"] } } })) > 0 || wasLive(row);
    const pending = await this.deps.db.contentVersion.findFirst({ where: { entityType: def.entity, entityId: id, status: "draft" } });
    if (pending) await this.assertPriceAllowed(req, auth, def, pending.data as Data, everLive ? await liveOf(def, this.deps.db, row) : null);
    let version = 0;
    try {
      await this.deps.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cv:${def.entity}:${id}`}))`;
        const draft = await tx.contentVersion.findFirst({ where: { entityType: def.entity, entityId: id, status: "draft" } });
        if (!draft) throw new ApiError("conflict", "There is no draft to publish");
        await this.applyVersion(tx, def, id, draft.data as Data);
        await tx.contentVersion.updateMany({ where: { entityType: def.entity, entityId: id, status: "published" }, data: { status: "superseded" } });
        await tx.contentVersion.update({ where: { id: draft.id }, data: { status: "published", publishedAt: this.deps.now(), publishedById: auth.userId, previewToken: null } });
        version = draft.version;
        await writeAudit(tx, metaOf(req), { action: `catalog.${def.path}.publish`, entity: def.entity, entityId: id, before: before ? json(before) : undefined, after: json({ version, ...(draft.data as Data) }) });
        await emitEvent(tx, "content.published", { type: def.entity, id }, { entityType: def.entity, entityId: id, version, action: "publish", tags: [...(CACHE_TAGS[def.entity] ?? [])] });
      });
    } catch (e) {
      throw mapDbError(e);
    }
    await this.invalidate(def);
    return this.get(def, id);
  }

  async rollback(def: TypeDef, req: FastifyRequest, auth: AuthContext, id: string, toVersion?: number) {
    const row = await def.delegate(this.deps.db).findUnique({ where: { id } });
    if (!row) throw new ApiError("not_found", `${def.entity} not found`);
    const before = await liveOf(def, this.deps.db, row);
    try {
      await this.deps.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cv:${def.entity}:${id}`}))`;
        const history = await tx.contentVersion.findMany({ where: { entityType: def.entity, entityId: id, status: { in: ["published", "superseded"] } }, orderBy: { version: "desc" } });
        const current = history.find((v) => v.status === "published");
        const target = toVersion ? history.find((v) => v.version === toVersion) : history.find((v) => v.status === "superseded" && (!current || v.version < current.version));
        if (!target) throw new ApiError("conflict", "There is no earlier published version to roll back to");
        if (current && target.version === current.version) throw new ApiError("conflict", "That version is already live");
        const last = await tx.contentVersion.findFirst({ where: { entityType: def.entity, entityId: id }, orderBy: { version: "desc" } });
        const data = target.data as Data;
        await this.assertPriceAllowed(req, auth, def, data, before);
        await this.applyVersion(tx, def, id, data);
        await tx.contentVersion.updateMany({ where: { entityType: def.entity, entityId: id, status: "published" }, data: { status: "superseded" } });
        const v = (last?.version ?? 0) + 1;
        await tx.contentVersion.create({ data: { entityType: def.entity, entityId: id, version: v, data: json(data), status: "published", publishedAt: this.deps.now(), publishedById: auth.userId, createdById: auth.userId } });
        await writeAudit(tx, metaOf(req), { action: `catalog.${def.path}.rollback`, entity: def.entity, entityId: id, before: json(before), after: json({ version: v, restoredFrom: target.version, ...data }) });
        await emitEvent(tx, "content.published", { type: def.entity, id }, { entityType: def.entity, entityId: id, version: v, action: "rollback", tags: [...(CACHE_TAGS[def.entity] ?? [])] });
      });
    } catch (e) {
      throw mapDbError(e);
    }
    await this.invalidate(def);
    return this.get(def, id);
  }

  async archive(def: TypeDef, req: FastifyRequest, auth: AuthContext, id: string) {
    const row = await def.delegate(this.deps.db).findUnique({ where: { id } });
    if (!row) throw new ApiError("not_found", `${def.entity} not found`);
    void auth;
    await this.deps.db.$transaction(async (tx) => {
      await def.delegate(tx).update({ where: { id }, data: { status: "archived" } });
      await writeAudit(tx, metaOf(req), { action: `catalog.${def.path}.archive`, entity: def.entity, entityId: id, before: snapshot({ status: row.status }), after: snapshot({ status: "archived" }) });
      await emitEvent(tx, "content.published", { type: def.entity, id }, { entityType: def.entity, entityId: id, version: 0, action: "archive", tags: [...(CACHE_TAGS[def.entity] ?? [])] });
    });
    await this.invalidate(def);
    return this.get(def, id);
  }

  /** Public preview of a draft by its unguessable token (not cached). */
  async preview(token: string) {
    const v = await this.deps.db.contentVersion.findUnique({ where: { previewToken: token } });
    if (!v || v.status !== "draft") throw new ApiError("not_found", "Preview not found");
    return { entityType: v.entityType, entityId: v.entityId, version: v.version, data: v.data as Data, draft: true };
  }
}

export function mapDbError(e: unknown): unknown {
  const code = (e as { code?: string }).code;
  const meta = (e as { meta?: { target?: unknown; field_name?: unknown } }).meta;
  if (code === "P2002") return new ApiError("conflict", "Another item already uses that value", { fields: meta?.target });
  if (code === "P2003") return new ApiError("validation_failed", "A referenced item does not exist", { field: meta?.field_name });
  // Raw Postgres errors arrive wrapped (quotes escaped); match the SQLSTATE and pull the constraint name.
  const msg = String((e as Error).message ?? "");
  const constraint = /constraint \\?"(\w+)\\?"/.exec(msg)?.[1];
  if (/23P01|violates exclusion constraint/.test(msg)) return new ApiError("conflict", "This overlaps an existing entry", { constraint });
  if (/23514|violates check constraint/.test(msg)) return new ApiError("validation_failed", "A value breaks a data rule", { constraint });  return e;
}
