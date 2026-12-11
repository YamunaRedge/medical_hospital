/**
 * Public hospital site (Milestone 6): what the patient-information, about/trust, careers and
 * legal pages and the Pharmacy store need beyond the catalogue.
 *
 * Reads (published rows only, tag-cached like PublicService): testimonials with recorded consent,
 * accreditations the hospital has CONFIRMED (none are seeded: the site never shows an
 * unconfirmed one), one camp, one job, the medicine catalogue with stock availability (never
 * quantities), and the public feature switches.
 *
 * Writes: camp registration and callback requests (public, rate limited per IP); job applications
 * and data requests need a signed-in account (the mobile is proven by the sign-in code). Every
 * write is audited and emits an outbox event without personal data.
 */
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import type { PublicCache } from "../lib/cache.ts";
import { afterCursor, decodeCursor, pageResult } from "../lib/cursor.ts";
import { flagEnabled } from "./flags.ts";
import { refCode } from "./ledger.ts";
import { istToday, onHandMap } from "./pharmacy.ts";
import { pub, type PublicService } from "./public.ts";

const PUB = { status: "published" as const };
/** Data requests are answered within 30 days (DPDP Act guidance; ASSUMPTIONS.md). */
const DATA_REQUEST_DAYS = 30;

async function withRef<T>(make: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await make();
    } catch (e) {
      const target = String((e as { meta?: { target?: unknown } }).meta?.target ?? "");
      if (i < 3 && (e as { code?: string }).code === "P2002" && target.includes("refCode")) continue;
      throw e;
    }
  }
}

const isUnique = (e: unknown) => (e as { code?: string }).code === "P2002";

/** Keyset cursor for name-ordered lists: base64url("<name>|<id>"). */
const nameCursor = {
  encode: (name: string, id: string) => Buffer.from(`${name}\u0000${id}`).toString("base64url"),
  decode: (c: string | undefined) => {
    if (!c) return null;
    const raw = Buffer.from(c, "base64url").toString("utf8");
    const at = raw.indexOf("\u0000");
    if (at < 1) throw new ApiError("bad_request", "Invalid cursor");
    return { name: raw.slice(0, at), id: raw.slice(at + 1) };
  },
};

const medicineSelect = {
  id: true,
  slug: true,
  genericName: true,
  brandName: true,
  brandNameTe: true,
  strength: true,
  form: true,
  packSize: true,
  rxRequired: true,
  mrpPaise: true,
  gstRateBp: true,
  descriptionTe: true,
  descriptionEn: true,
  updatedAt: true,
} satisfies Prisma.MedicineSelect;

export class SiteService {
  constructor(
    private readonly deps: Deps,
    private readonly cache: PublicCache,
    private readonly reachable: (auth: AuthContext) => Promise<Set<string>>,
    private readonly media?: Pick<PublicService, "withMedia">,
  ) {}

  private c<T>(id: string, tags: string[], load: () => Promise<T>) {
    return this.cache.wrap(id, tags, load);
  }

  // ------------------------------------------------------------ reads

  /** An information page and its published text blocks (rendered as plain text by the site). */
  async page(key: string) {
    const [v] = await this.c(`page:${key}`, ["content"], async () => {
      const p = await this.deps.db.page.findFirst({
        where: { key, ...PUB },
        select: { key: true, site: true, titleTe: true, titleEn: true, metaDescTe: true, metaDescEn: true, updatedAt: true, blocks: { where: PUB, orderBy: { sortOrder: "asc" }, select: { key: true, type: true, te: true, en: true, sortOrder: true, updatedAt: true } } },
      });
      if (!p) return null;
      const updated = [p.updatedAt, ...p.blocks.map((b) => b.updatedAt)].reduce((a, b) => (b > a ? b : a));
      return { ...pub(p), blocks: p.blocks.map(pub), updatedAt: updated.toISOString() };
    });
    if (!v) throw new ApiError("not_found", "Page not found");
    return v;
  }

  async testimonials() {
    // Each story carries its consented photo (as public media) and its department's name.
    return this.c("testimonials", ["testimonials", "departments"], async () => {
      const rows = await this.deps.db.testimonial.findMany({
        where: { ...PUB, consentGiven: true },
        orderBy: { sortOrder: "asc" },
        select: { id: true, displayNameTe: true, displayNameEn: true, quoteTe: true, quoteEn: true, departmentId: true, mediaId: true, sortOrder: true, publishedAt: true, department: { select: { slug: true, nameTe: true, nameEn: true } } },
      });
      return { items: this.media ? await this.media.withMedia(rows) : rows.map(pub) };
    });
  }

  async accreditations(site: "hospital" | "college") {
    return this.c(`accreditations:${site}`, ["accreditations"], async () => ({
      items: (
        await this.deps.db.accreditation.findMany({
          where: { site, confirmed: true, OR: [{ validTo: null }, { validTo: { gte: new Date(this.deps.now().toISOString().slice(0, 10)) } }] },
          orderBy: { sortOrder: "asc" },
          select: { id: true, key: true, nameTe: true, nameEn: true, issuerTe: true, issuerEn: true, validTo: true },
        })
      ).map(pub),
    }));
  }

  async camp(slug: string) {
    const [v] = await this.c(`camp:${slug}`, ["camps"], async () => {
      const row = await this.deps.db.camp.findFirst({ where: { slug, ...PUB }, include: { _count: { select: { registrations: true } } } });
      if (!row) return null;
      const { _count, ...rest } = row;
      return { ...pub(rest), registered: _count.registrations, full: row.capacity !== null && _count.registrations >= row.capacity, ended: row.endsAt <= this.deps.now() };
    });
    if (!v) throw new ApiError("not_found", "Camp not found");
    return v;
  }

  async job(slug: string) {
    const [v] = await this.c(`job:${slug}`, ["jobs"], async () => {
      const row = await this.deps.db.job.findFirst({ where: { slug, ...PUB } });
      return row ? { ...pub(row), open: row.closesAt === null || row.closesAt > this.deps.now() } : null;
    });
    if (!v) throw new ApiError("not_found", "Job not found");
    return v;
  }

  /**
   * Sellable (unexpired) stock, read live on every request (one grouped query per page), so the
   * store never shows "in stock" from a stale cache. Only yes/no leaves the API, never quantities.
   */
  private async inStock(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const onHand = await onHandMap(this.deps.db, ids, istToday(this.deps.now()));
    return new Set([...onHand].filter(([, n]) => n > 0).map(([id]) => id));
  }

  private medicineOut(m: Record<string, unknown> & { id: string }, stock: Set<string>) {
    return { ...m, inStock: stock.has(m.id) };
  }

  async medicines(q: { form?: string; q?: string; rx?: "yes" | "no"; cursor?: string; limit: number }) {
    const after = nameCursor.decode(q.cursor);
    const where: Prisma.MedicineWhereInput = {
      ...PUB,
      ...(q.form ? { form: q.form as Prisma.EnumMedicineFormFilter["equals"] } : {}),
      ...(q.rx ? { rxRequired: q.rx === "yes" } : {}),
      ...(q.q ? { OR: [{ brandName: { contains: q.q, mode: "insensitive" } }, { genericName: { contains: q.q, mode: "insensitive" } }, { brandNameTe: { contains: q.q } }] } : {}),
      ...(after ? { AND: [{ OR: [{ brandName: { gt: after.name } }, { brandName: after.name, id: { gt: after.id } }] }] } : {}),
    };
    const key = `medicines:${q.form ?? ""}:${q.rx ?? ""}:${(q.q ?? "").toLowerCase()}:${q.cursor ?? ""}:${q.limit}`;
    const [v] = await this.c(key, ["medicines"], async () => {
      const rows = await this.deps.db.medicine.findMany({ where, orderBy: [{ brandName: "asc" }, { id: "asc" }], take: q.limit + 1, select: medicineSelect });
      const page = rows.slice(0, q.limit);
      const last = page[page.length - 1];
      return { items: page.map((m) => pub(m) as Record<string, unknown> & { id: string }), nextCursor: rows.length > q.limit && last ? nameCursor.encode(last.brandName, last.id) : null };
    });
    const stock = await this.inStock(v.items.map((m) => m.id));
    return { items: v.items.map((m) => this.medicineOut(m, stock)), nextCursor: v.nextCursor };
  }

  async medicineForms() {
    const [v] = await this.c("medicine-forms", ["medicines"], async () => ({ items: (await this.deps.db.medicine.groupBy({ by: ["form"], where: PUB, _count: { _all: true }, orderBy: { form: "asc" } })).map((r) => ({ form: r.form, count: r._count._all })) }));
    return v;
  }

  async medicine(slug: string) {
    const [v] = await this.c(`medicine:${slug}`, ["medicines"], async () => {
      const m = await this.deps.db.medicine.findFirst({ where: { slug, ...PUB }, select: { ...medicineSelect, substitutes: { where: { substitute: PUB }, select: { substitute: { select: medicineSelect } } } } });
      if (!m) return null;
      const { substitutes, ...row } = m;
      return { row: pub(row) as Record<string, unknown> & { id: string }, subs: substitutes.map((s) => pub(s.substitute) as Record<string, unknown> & { id: string }) };
    });
    if (!v) throw new ApiError("not_found", "Medicine not found");
    const stock = await this.inStock([v.row.id, ...v.subs.map((s) => s.id)]);
    return { ...this.medicineOut(v.row, stock), substitutes: v.subs.map((s) => this.medicineOut(s, stock)) };
  }

  /** Switches the public site needs to render the right flow (not cached: a flag flip shows at once). */
  async features() {
    return { onlinePharmacy: await flagEnabled(this.deps, "ENABLE_ONLINE_PHARMACY") };
  }

  // ------------------------------------------------------------ public writes

  async registerCamp(req: FastifyRequest, slug: string, body: { name: string; mobile: string; ageYears?: number | null; consent: true }) {
    const camp = await this.deps.db.camp.findFirst({ where: { slug, ...PUB }, select: { id: true, capacity: true, endsAt: true } });
    if (!camp) throw new ApiError("not_found", "Camp not found");
    if (camp.endsAt <= this.deps.now()) throw new ApiError("conflict", "This camp is over");
    try {
      const row = await this.deps.db.$transaction(async (tx) => {
        // Serialise registrations per camp so the capacity can never be exceeded.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`camp:${camp.id}`}))`;
        if (camp.capacity !== null && (await tx.campRegistration.count({ where: { campId: camp.id } })) >= camp.capacity) throw new ApiError("conflict", "This camp is full");
        const r = await tx.campRegistration.create({ data: { campId: camp.id, name: body.name, mobile: body.mobile, ageYears: body.ageYears ?? null, consentAt: this.deps.now() } });
        await writeAudit(tx, metaOf(req), { action: "camp.register", entity: "CampRegistration", entityId: r.id, after: snapshot({ campId: camp.id }) });
        await emitEvent(tx, "camp.registered", { type: "CampRegistration", id: r.id }, { campId: camp.id, registrationId: r.id });
        return r;
      });
      await this.cache.invalidate(["camps"]).catch(() => undefined);
      return { id: row.id, campSlug: slug, createdAt: row.createdAt.toISOString() };
    } catch (e) {
      if (isUnique(e)) throw new ApiError("conflict", "This mobile number is already registered for this camp", { reason: "already_registered" });
      throw e;
    }
  }

  async callback(req: FastifyRequest, body: { kind: "estimate" | "outstation" | "contact" | "referrer"; name: string; mobile: string; town?: string | null; serviceId?: string | null; message?: string | null; locale: "te" | "en"; consent: true }) {
    if (body.serviceId && !(await this.deps.db.service.findFirst({ where: { id: body.serviceId, ...PUB }, select: { id: true } }))) throw new ApiError("not_found", "Service not found");
    const row = await withRef(() =>
      this.deps.db.$transaction(async (tx) => {
        const r = await tx.callbackRequest.create({ data: { refCode: refCode("CB", 6), kind: body.kind, name: body.name, mobile: body.mobile, town: body.town ?? null, serviceId: body.serviceId ?? null, message: body.message ?? null, locale: body.locale, consentAt: this.deps.now() } });
        await writeAudit(tx, metaOf(req), { action: "callback.request", entity: "CallbackRequest", entityId: r.id, after: snapshot({ refCode: r.refCode, kind: r.kind, serviceId: r.serviceId }) });
        await emitEvent(tx, "callback.requested", { type: "CallbackRequest", id: r.id }, { callbackId: r.id, refCode: r.refCode, kind: r.kind });
        return r;
      }),
    );
    return { id: row.id, refCode: row.refCode, kind: row.kind, status: row.status, createdAt: row.createdAt.toISOString() };
  }

  // ------------------------------------------------------------ signed-in writes

  async applyJob(req: FastifyRequest, auth: AuthContext, slug: string, body: { name: string; email?: string | null; resumeFileId: string; coverNote?: string | null }) {
    const job = await this.deps.db.job.findFirst({ where: { slug, ...PUB }, select: { id: true, closesAt: true } });
    if (!job) throw new ApiError("not_found", "Job not found");
    if (job.closesAt && job.closesAt <= this.deps.now()) throw new ApiError("conflict", "Applications for this job are closed");
    const user = await this.deps.db.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { mobile: true } });
    if (!user.mobile) throw new ApiError("validation_failed", "Sign in with your mobile number to apply");
    const f = await this.deps.db.fileObject.findUnique({ where: { id: body.resumeFileId } });
    // Same answer for "not yours" and "not there" (no existence oracle).
    if (!f || f.deletedAt || f.ownerUserId !== auth.userId || f.purpose !== "resume" || !f.uploadedAt) throw new ApiError("not_found", "Resume file not found");
    const dup = await this.deps.db.jobApplication.findFirst({ where: { jobId: job.id, mobile: user.mobile }, select: { id: true } });
    if (dup) throw new ApiError("conflict", "You have already applied for this job", { reason: "already_applied" });
    // The unique (jobId, mobile) index settles two parallel submissions (double click, two tabs).
    const row = await this.deps.db
      .$transaction(async (tx) => {
        const a = await tx.jobApplication.create({ data: { jobId: job.id, name: body.name, mobile: user.mobile!, email: body.email ?? null, resumeFileId: f.id, coverNote: body.coverNote ?? null } });
        await writeAudit(tx, metaOf(req), { action: "job.apply", entity: "JobApplication", entityId: a.id, after: snapshot({ jobId: job.id, resumeFileId: f.id }) });
        await emitEvent(tx, "job.applied", { type: "JobApplication", id: a.id }, { jobId: job.id, applicationId: a.id });
        return a;
      })
      .catch((e: unknown) => {
        if (isUnique(e)) throw new ApiError("conflict", "You have already applied for this job", { reason: "already_applied" });
        throw e;
      });
    return { id: row.id, jobSlug: slug, status: row.status, createdAt: row.createdAt.toISOString() };
  }

  private dataRequestOut(r: Prisma.DataRequestGetPayload<object>) {
    return { id: r.id, refCode: r.refCode, patientId: r.patientId, type: r.type, status: r.status, details: r.details, resolution: r.resolution, dueAt: r.dueAt.toISOString(), resolvedAt: r.resolvedAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString() };
  }

  async requestData(req: FastifyRequest, auth: AuthContext, body: { type: "export" | "correct" | "delete"; patientId?: string | null; details?: string | null }) {
    if (!auth.roles.includes("patient")) throw new ApiError("forbidden", "Patient accounts only");
    const patientId = body.patientId ?? auth.patientId;
    if (!patientId) throw new ApiError("validation_failed", "Register as a patient first (patientId)");
    if (!(await this.reachable(auth)).has(patientId)) throw new ApiError("not_found", "Patient not found");
    if (body.type === "correct" && !body.details) throw new ApiError("validation_failed", "Say what should be corrected (details)");
    const row = await withRef(() =>
      this.deps.db.$transaction(async (tx) => {
        // One open request per patient and type: serialise per (patient, type), then check.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`datareq:${patientId}:${body.type}`}))`;
        const open = await tx.dataRequest.findFirst({ where: { patientId, type: body.type, status: { in: ["received", "in_progress"] } }, select: { refCode: true } });
        if (open) throw new ApiError("conflict", `A ${body.type} request is already open (${open.refCode})`, { reason: "already_open", refCode: open.refCode });
        const r = await tx.dataRequest.create({ data: { refCode: refCode("DR", 7), patientId, type: body.type, details: body.details ?? null, dueAt: new Date(this.deps.now().getTime() + DATA_REQUEST_DAYS * 86_400_000) } });
        await writeAudit(tx, metaOf(req), { action: "datarequest.create", entity: "DataRequest", entityId: r.id, after: snapshot({ refCode: r.refCode, type: r.type, patientId }) });
        await emitEvent(tx, "datarequest.received", { type: "DataRequest", id: r.id }, { dataRequestId: r.id, patientId, type: r.type });
        return r;
      }),
    );
    return this.dataRequestOut(row);
  }

  async myDataRequests(auth: AuthContext) {
    if (!auth.roles.includes("patient")) throw new ApiError("forbidden", "Patient accounts only");
    const ids = [...(await this.reachable(auth))];
    const rows = await this.deps.db.dataRequest.findMany({ where: { patientId: { in: ids } }, orderBy: { createdAt: "desc" }, take: 50 });
    return { items: rows.map((r) => this.dataRequestOut(r)), nextCursor: null };
  }

  // ------------------------------------------------------------ staff (reception, admin)

  async listCallbacks(q: { cursor?: string; limit: number; status?: "received" | "called" | "closed" }) {
    const rows = await this.deps.db.callbackRequest.findMany({ where: { ...(q.status ? { status: q.status } : {}), ...afterCursor(decodeCursor(q.cursor)) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1, include: { service: { select: { id: true, nameEn: true, nameTe: true } } } });
    const page = pageResult(rows, q.limit);
    return { items: page.rows.map((r) => ({ id: r.id, refCode: r.refCode, kind: r.kind, name: r.name, mobile: r.mobile, town: r.town, service: r.service, message: r.message, locale: r.locale, status: r.status, note: r.note, handledAt: r.handledAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString() })), nextCursor: page.nextCursor };
  }

  async updateCallback(req: FastifyRequest, auth: AuthContext, id: string, body: { status: "called" | "closed"; note?: string | null }) {
    const before = await this.deps.db.callbackRequest.findUnique({ where: { id } });
    if (!before) throw new ApiError("not_found", "Callback request not found");
    if (before.status === "closed") throw new ApiError("conflict", "This request is already closed");
    const row = await this.deps.db.$transaction(async (tx) => {
      const r = await tx.callbackRequest.update({ where: { id }, data: { status: body.status, note: body.note ?? before.note, handledById: auth.userId, handledAt: this.deps.now() } });
      await writeAudit(tx, metaOf(req), { action: "callback.update", entity: "CallbackRequest", entityId: id, before: snapshot({ status: before.status }), after: snapshot({ status: r.status }) });
      return r;
    });
    return { id: row.id, refCode: row.refCode, status: row.status, handledAt: row.handledAt?.toISOString() ?? null };
  }
}
