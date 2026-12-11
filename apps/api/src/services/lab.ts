/**
 * Lab: orders (from doctors, the Book Test store and reception), samples with barcodes,
 * structured results (encrypted), report files (encrypted at rest), verify and release.
 *
 *   created / scheduled -> sample_collected -> result_entered -> verified -> released
 * (awaiting_payment: an online store order not paid yet; no sample is taken before payment.)
 *
 * Who sees a report: lab staff and doctors (labreport.read), and the patient (or the family
 * account) only after release. Downloads are always short-lived signed links served by the API.
 */
import { randomInt } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { decodeCursor, afterCursor, pageResult } from "../lib/cursor.ts";
import { denied } from "../plugins/auth.ts";
import { encryptAtRest, signedContentUrl } from "./files.ts";

const resultAad = (itemId: string) => `LabResult:${itemId}`;
const COLLECTABLE = ["created", "scheduled"] as const;

const orderInclude = {
  patient: { select: { uhid: true, name: true } },
  items: { include: { labTest: { select: { nameEn: true, nameTe: true } }, package: { select: { nameEn: true, nameTe: true } }, results: { orderBy: { enteredAt: "desc" }, take: 1 } } },
  samples: true,
  reports: { orderBy: { version: "desc" } },
} satisfies Prisma.LabOrderInclude;
type OrderRow = Prisma.LabOrderGetPayload<{ include: typeof orderInclude }>;

export class LabService {
  constructor(
    private readonly deps: Deps,
    private readonly reachable: (auth: AuthContext) => Promise<Set<string>>,
  ) {}

  private out(o: OrderRow, withValues: boolean) {
    const released = o.status === "released";
    return {
      id: o.id,
      orderNo: o.orderNo,
      patientId: o.patientId,
      patientUhid: o.patient.uhid,
      patientName: o.patient.name,
      source: o.source,
      status: o.status,
      priority: o.priority,
      slotStart: o.slotStart?.toISOString() ?? null,
      /** The doctor's test slip uploaded at Book Test checkout (optional), for the lab to check. */
      rxFileId: o.rxFileId,
      /** Set for Book Test orders: the patient's tracking page is /book-test/orders/<storeOrderId>. */
      storeOrderId: o.storeOrderId,
      createdAt: o.createdAt.toISOString(),
      turnaround: { collectedAt: o.collectedAt?.toISOString() ?? null, resultEnteredAt: o.resultEnteredAt?.toISOString() ?? null, verifiedAt: o.verifiedAt?.toISOString() ?? null, releasedAt: o.releasedAt?.toISOString() ?? null },
      items: o.items.map((i) => ({
        id: i.id,
        labTestId: i.labTestId,
        packageId: i.packageId,
        nameEn: i.labTest?.nameEn ?? i.package?.nameEn ?? "",
        nameTe: i.labTest?.nameTe ?? i.package?.nameTe ?? "",
        status: i.status,
        values: withValues && i.results[0] ? (JSON.parse(this.deps.cipher.decrypt(i.results[0].valuesEnc, resultAad(i.id))) as unknown[]) : null,
      })),
      samples: o.samples.map((s) => ({ id: s.id, barcode: s.barcode, sampleType: s.sampleType, status: s.status, collectedAt: s.collectedAt?.toISOString() ?? null })),
      reports: o.reports.filter((r) => withValues || released || r.releasedAt).map((r) => ({ id: r.id, version: r.version, verifiedAt: r.verifiedAt?.toISOString() ?? null, releasedAt: r.releasedAt?.toISOString() ?? null })),
    };
  }

  private async load(id: string): Promise<OrderRow> {
    const o = await this.deps.db.labOrder.findUnique({ where: { id }, include: orderInclude });
    if (!o) throw new ApiError("not_found", "Lab order not found");
    return o;
  }

  async list(q: { cursor?: string; limit: number; status?: Prisma.LabOrderWhereInput["status"]; patientId?: string }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.deps.db.labOrder.findMany({
      where: { AND: [afterCursor(c), q.status ? { status: q.status } : {}, q.patientId ? { patientId: q.patientId } : {}] },
      include: orderInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: q.limit + 1,
    });
    const page = pageResult(rows, q.limit);
    return { items: page.rows.map((o) => this.out(o, false)), nextCursor: page.nextCursor };
  }

  /** Staff (labreport.read) see everything; a patient account sees its own orders, values only after release. */
  async get(req: FastifyRequest, auth: AuthContext, id: string) {
    const o = await this.load(id);
    if (auth.permissions.has("labreport.read")) {
      if (o.items.some((i) => i.results.length)) await writeAudit(this.deps.db, metaOf(req), { action: "lab.result.read", entity: "LabOrder", entityId: id });
      return this.out(o, true);
    }
    if (auth.roles.includes("patient") && (await this.reachable(auth)).has(o.patientId)) return this.out(o, o.status === "released");
    throw new ApiError("not_found", "Lab order not found");
  }

  async mine(auth: AuthContext) {
    const ids = await this.reachable(auth);
    const rows = await this.deps.db.labOrder.findMany({ where: { patientId: { in: [...ids] } }, include: orderInclude, orderBy: { createdAt: "desc" }, take: 50 });
    return { items: rows.map((o) => this.out(o, o.status === "released")) };
  }

  async collectSample(req: FastifyRequest, auth: AuthContext, id: string, body: { sampleType: string; barcode?: string }) {
    const o = await this.load(id);
    if (o.status === "awaiting_payment") throw new ApiError("conflict", "This order is not paid yet");
    if (!(COLLECTABLE as readonly string[]).includes(o.status) && o.status !== "sample_collected") throw new ApiError("conflict", `No sample can be collected for a ${o.status} order`);
    const barcode = body.barcode ?? `S${o.orderNo.slice(-6)}${String(randomInt(100, 999))}`;
    const sample = await this.deps.db.$transaction(async (tx) => {
      const s = await tx.sample.create({ data: { labOrderId: id, barcode, sampleType: body.sampleType, status: "collected", collectedById: auth.userId, collectedAt: this.deps.now() } });
      await tx.labOrder.updateMany({ where: { id, status: { in: [...COLLECTABLE] } }, data: { status: "sample_collected", collectedAt: this.deps.now() } });
      await tx.labOrderItem.updateMany({ where: { labOrderId: id, status: "pending" }, data: { status: "in_progress" } });
      await writeAudit(tx, metaOf(req), { action: "lab.sample.collect", entity: "Sample", entityId: s.id, after: snapshot({ labOrderId: id, barcode, sampleType: body.sampleType }) });
      await emitEvent(tx, "lab.sample.collected", { type: "LabOrder", id }, { labOrderId: id, sampleId: s.id, barcode });
      return s;
    });
    return { id: sample.id, barcode: sample.barcode, status: sample.status };
  }

  async enterResults(req: FastifyRequest, auth: AuthContext, id: string, items: { labOrderItemId: string; values: unknown[] }[]) {
    const o = await this.load(id);
    if (!["sample_collected", "processing", "result_entered"].includes(o.status)) throw new ApiError("conflict", `Results cannot be entered for a ${o.status} order`);
    const own = new Set(o.items.map((i) => i.id));
    if (items.some((i) => !own.has(i.labOrderItemId))) throw new ApiError("validation_failed", "An item does not belong to this order");
    await this.deps.db.$transaction(async (tx) => {
      for (const i of items) {
        await tx.labResult.create({ data: { labOrderItemId: i.labOrderItemId, valuesEnc: this.deps.cipher.encrypt(JSON.stringify(i.values), resultAad(i.labOrderItemId)), keyId: this.deps.cipher.keyId, enteredById: auth.userId, enteredAt: this.deps.now() } });
        await tx.labOrderItem.update({ where: { id: i.labOrderItemId }, data: { status: "done" } });
      }
      const pending = await tx.labOrderItem.count({ where: { labOrderId: id, status: { notIn: ["done", "cancelled"] } } });
      await tx.labOrder.update({ where: { id }, data: pending === 0 ? { status: "result_entered", resultEnteredAt: this.deps.now() } : { status: "processing" } });
      await writeAudit(tx, metaOf(req), { action: "lab.result.enter", entity: "LabOrder", entityId: id, after: snapshot({ items: items.length, complete: pending === 0 }) });
    });
    return this.out(await this.load(id), true);
  }

  /** Attaches an uploaded PDF as the next report version and encrypts it at rest. */
  async attachReport(req: FastifyRequest, auth: AuthContext, id: string, fileId: string) {
    const o = await this.load(id);
    if (!["result_entered", "verified", "released"].includes(o.status)) throw new ApiError("conflict", "Enter the results before attaching the report");
    const f = await this.deps.db.fileObject.findUnique({ where: { id: fileId } });
    if (!f || f.deletedAt || f.ownerUserId !== auth.userId || f.purpose !== "lab_report") throw new ApiError("not_found", "File not found");
    if (!f.uploadedAt || f.avStatus === "infected") throw new ApiError("conflict", "The upload has not been completed");
    if (await this.deps.db.labReport.findFirst({ where: { fileId } })) throw new ApiError("conflict", "This file is already attached to a report");
    await encryptAtRest(this.deps, fileId);
    const r = await this.deps.db.$transaction(async (tx) => {
      const last = await tx.labReport.findFirst({ where: { labOrderId: id }, orderBy: { version: "desc" }, select: { version: true } });
      const rep = await tx.labReport.create({ data: { labOrderId: id, fileId, version: (last?.version ?? 0) + 1 } });
      // A new version must be verified and released again.
      await tx.labOrder.update({ where: { id }, data: { status: "result_entered", verifiedAt: null } });
      await writeAudit(tx, metaOf(req), { action: "lab.report.attach", entity: "LabReport", entityId: rep.id, after: snapshot({ labOrderId: id, fileId, version: rep.version, encrypted: true }) });
      return rep;
    });
    return { id: r.id, version: r.version };
  }

  private async loadReport(id: string) {
    const r = await this.deps.db.labReport.findUnique({ where: { id }, include: { labOrder: true } });
    if (!r) throw new ApiError("not_found", "Report not found");
    return r;
  }

  async verify(req: FastifyRequest, auth: AuthContext, reportId: string) {
    const r = await this.loadReport(reportId);
    if (r.verifiedAt) throw new ApiError("conflict", "Already verified");
    const latest = await this.deps.db.labReport.findFirst({ where: { labOrderId: r.labOrderId }, orderBy: { version: "desc" }, select: { id: true } });
    if (latest?.id !== r.id) throw new ApiError("conflict", "Only the latest report version can be verified");
    await this.deps.db.$transaction(async (tx) => {
      const n = await tx.labReport.updateMany({ where: { id: reportId, verifiedAt: null }, data: { verifiedAt: this.deps.now(), verifiedById: auth.userId } });
      if (n.count !== 1) throw new ApiError("conflict", "The report changed meanwhile");
      await tx.labResult.updateMany({ where: { item: { labOrderId: r.labOrderId }, verifiedAt: null }, data: { verifiedAt: this.deps.now(), verifiedById: auth.userId } });
      await tx.labOrder.update({ where: { id: r.labOrderId }, data: { status: "verified", verifiedAt: this.deps.now() } });
      await writeAudit(tx, metaOf(req), { action: "lab.report.verify", entity: "LabReport", entityId: reportId, after: snapshot({ labOrderId: r.labOrderId, version: r.version }) });
    });
    return { id: reportId, verified: true };
  }

  async release(req: FastifyRequest, auth: AuthContext, reportId: string) {
    const r = await this.loadReport(reportId);
    if (!r.verifiedAt) throw new ApiError("conflict", "A report must be verified before it is released");
    if (r.releasedAt) throw new ApiError("conflict", "Already released");
    const latest = await this.deps.db.labReport.findFirst({ where: { labOrderId: r.labOrderId }, orderBy: { version: "desc" }, select: { id: true } });
    if (latest?.id !== r.id || r.labOrder.status !== "verified") throw new ApiError("conflict", "Only the latest, verified report version can be released");
    await this.deps.db.$transaction(async (tx) => {
      const n = await tx.labReport.updateMany({ where: { id: reportId, releasedAt: null }, data: { releasedAt: this.deps.now(), releasedById: auth.userId } });
      if (n.count !== 1) throw new ApiError("conflict", "The report changed meanwhile");
      // Conditional: a newer version attached meanwhile moves the order back to result_entered.
      const o = await tx.labOrder.updateMany({ where: { id: r.labOrderId, status: "verified" }, data: { status: "released", releasedAt: this.deps.now() } });
      if (o.count !== 1) throw new ApiError("conflict", "The order changed meanwhile");
      if (r.labOrder.storeOrderId) await tx.storeOrder.updateMany({ where: { id: r.labOrder.storeOrderId, status: { in: ["confirmed", "in_progress", "ready"] } }, data: { status: "completed" } });
      await writeAudit(tx, metaOf(req), { action: "lab.report.release", entity: "LabReport", entityId: reportId, after: snapshot({ labOrderId: r.labOrderId, version: r.version }) });
      await emitEvent(tx, "lab.report.released", { type: "LabReport", id: reportId }, { labOrderId: r.labOrderId, patientId: r.labOrder.patientId, reportId });
    });
    return { id: reportId, released: true };
  }

  /** A signed, 5-minute link to the decrypted report. Staff: labreport.read. Patients: own, released. */
  async downloadLink(req: FastifyRequest, auth: AuthContext, reportId: string) {
    const r = await this.deps.db.labReport.findUnique({ where: { id: reportId }, include: { labOrder: { select: { patientId: true } }, file: true } });
    if (!r) throw new ApiError("not_found", "Report not found");
    const staff = auth.permissions.has("labreport.read");
    const owner = !staff && auth.roles.includes("patient") && r.releasedAt !== null && (await this.reachable(auth)).has(r.labOrder.patientId);
    if (!staff && !owner) {
      await denied(this.deps, req, "lab report not available to this account", "LabReport", reportId).catch(() => undefined);
      throw new ApiError("not_found", "Report not found");
    }
    if (!r.file.encrypted || r.file.deletedAt) throw new ApiError("conflict", "The report file is not available");
    return signedContentUrl(this.deps, req, auth, r.file);
  }
}
