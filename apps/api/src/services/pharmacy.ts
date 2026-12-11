/**
 * Pharmacy: medicines, batches, the append-only stock ledger, orders, Rx verification,
 * substitutes, pick-up codes, low-stock and near-expiry reports.
 *
 *   rx_pending -> rx_verified -> ready (pick-up code sent) -> collected (stock decremented)
 *   store orders paid online:  awaiting_payment -> paid -> ready -> collected
 *
 * Stock never goes negative: a sale allocates first-expiry-first-out under row locks on the
 * medicine's batches, refuses when there is not enough sellable stock, and the database CHECK
 * (StockBatch.qty >= 0) is the last line. Every change is a StockMovement row (the ledger).
 */
import type { FastifyRequest } from "fastify";
import { randomInt } from "node:crypto";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { splitMrp } from "../domain/billing.ts";
import { allocateFefo, isLowStock, isNearExpiry, pickupCode } from "../domain/stock.ts";
import { ApiError } from "../errors.ts";
import type { PublicCache } from "../lib/cache.ts";
import { afterCursor, decodeCursor, pageResult } from "../lib/cursor.ts";
import { denied } from "../plugins/auth.ts";
import { addLinesTx, billForVisitTx, openBillTx } from "./ledger.ts";

type Tx = Prisma.TransactionClient;
type MedicineRow = Prisma.MedicineGetPayload<object>;

export const istToday = (d: Date) => new Date(`${new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)}T00:00:00Z`);

export function medicineOut(m: MedicineRow, onHand?: number) {
  return {
    id: m.id,
    sku: m.sku,
    slug: m.slug,
    genericName: m.genericName,
    brandName: m.brandName,
    brandNameTe: m.brandNameTe,
    strength: m.strength,
    form: m.form,
    packSize: m.packSize,
    rxRequired: m.rxRequired,
    scheduleClass: m.scheduleClass,
    hsnCode: m.hsnCode,
    gstRateBp: m.gstRateBp,
    mrpPaise: m.mrpPaise,
    reorderLevel: m.reorderLevel,
    status: m.status,
    ...(onHand === undefined ? {} : { onHand }),
  };
}

const orderInclude = {
  patient: { select: { uhid: true, name: true, mobile: true } },
  items: { include: { medicine: { select: { brandName: true, brandNameTe: true, genericName: true, strength: true, rxRequired: true } } } },
} satisfies Prisma.PharmacyOrderInclude;
type OrderRow = Prisma.PharmacyOrderGetPayload<{ include: typeof orderInclude }>;

function orderOut(o: OrderRow, showCode: boolean) {
  return {
    id: o.id,
    orderNo: o.orderNo,
    patientId: o.patientId,
    patientUhid: o.patient.uhid,
    patientName: o.patient.name,
    source: o.source,
    status: o.status,
    prescriptionId: o.prescriptionId,
    rxFileId: o.rxFileId,
    storeOrderId: o.storeOrderId,
    pickupCode: showCode ? o.pickupCode : null,
    rejectReason: o.rejectReason,
    readyAt: o.readyAt?.toISOString() ?? null,
    collectedAt: o.collectedAt?.toISOString() ?? null,
    createdAt: o.createdAt.toISOString(),
    items: o.items.map((i) => ({ id: i.id, medicineId: i.medicineId, name: `${i.medicine.brandName} ${i.medicine.strength}`, nameTe: i.medicine.brandNameTe, genericName: i.medicine.genericName, qty: i.qty, unitPricePaise: i.unitPricePaise, gstPaise: i.gstPaise, substitutedFromMedicineId: i.substitutedFromMedicineId })),
    totalPaise: o.items.reduce((a, i) => a + i.qty * (i.unitPricePaise + i.gstPaise), 0),
  };
}

/** Sellable stock (unexpired) for a set of medicines. */
export async function onHandMap(db: Tx | Deps["db"], medicineIds: string[], asOf: Date): Promise<Map<string, number>> {
  const rows = await db.stockBatch.groupBy({ by: ["medicineId"], where: { medicineId: { in: medicineIds }, expiryDate: { gte: asOf } }, _sum: { qty: true } });
  return new Map(rows.map((r) => [r.medicineId, r._sum.qty ?? 0]));
}

export class PharmacyService {
  constructor(
    private readonly deps: Deps,
    private readonly reachable: (auth: AuthContext) => Promise<Set<string>>,
    private readonly cache?: PublicCache,
  ) {}

  /** The public catalogue (SiteService.medicines/medicine) is tag-cached; clear it after every committed change. */
  private async catalogueChanged() {
    await this.cache?.invalidate(["medicines"]).catch(() => undefined);
  }

  // ------------------------------------------------------------ medicines

  async listMedicines(q: { cursor?: string; limit: number; q?: string }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.deps.db.medicine.findMany({
      where: { AND: [afterCursor(c), q.q ? { OR: [{ brandName: { contains: q.q, mode: "insensitive" } }, { genericName: { contains: q.q, mode: "insensitive" } }, { sku: q.q.toUpperCase() }] } : {}] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: q.limit + 1,
    });
    const page = pageResult(rows, q.limit);
    const stock = await onHandMap(this.deps.db, page.rows.map((r) => r.id), istToday(this.deps.now()));
    return { items: page.rows.map((m) => medicineOut(m, stock.get(m.id) ?? 0)), nextCursor: page.nextCursor };
  }

  async createMedicine(req: FastifyRequest, auth: AuthContext, body: Omit<Prisma.MedicineCreateInput, "status" | "mock">) {
    if (!auth.permissions.has("price.edit")) throw await denied(this.deps, req, "missing price.edit", "Medicine");
    const m = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.medicine.create({ data: { ...body, status: "published", publishedAt: this.deps.now() } });
      await writeAudit(tx, metaOf(req), { action: "medicine.create", entity: "Medicine", entityId: row.id, after: snapshot({ sku: row.sku, mrpPaise: row.mrpPaise, gstRateBp: row.gstRateBp }) });
      return row;
    });
    await this.catalogueChanged();
    return medicineOut(m, 0);
  }

  async updateMedicine(req: FastifyRequest, auth: AuthContext, id: string, body: Partial<Omit<Prisma.MedicineCreateInput, "status" | "mock">>) {
    const before = await this.deps.db.medicine.findUnique({ where: { id } });
    if (!before) throw new ApiError("not_found", "Medicine not found");
    const priceChange = (body.mrpPaise !== undefined && body.mrpPaise !== before.mrpPaise) || (body.gstRateBp !== undefined && body.gstRateBp !== before.gstRateBp);
    if (priceChange && !auth.permissions.has("price.edit")) throw await denied(this.deps, req, "missing price.edit", "Medicine", id);
    const m = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.medicine.update({ where: { id }, data: body });
      await writeAudit(tx, metaOf(req), { action: "medicine.update", entity: "Medicine", entityId: id, before: snapshot(before, Object.keys(body)), after: snapshot(row, Object.keys(body)) });
      return row;
    });
    await this.catalogueChanged();
    return medicineOut(m);
  }

  async addSubstitution(req: FastifyRequest, auth: AuthContext, body: { medicineId: string; substituteMedicineId: string; noteTe?: string | null; noteEn?: string | null }) {
    if (body.medicineId === body.substituteMedicineId) throw new ApiError("validation_failed", "A medicine cannot substitute itself");
    const [a, b] = await Promise.all([this.deps.db.medicine.findUnique({ where: { id: body.medicineId } }), this.deps.db.medicine.findUnique({ where: { id: body.substituteMedicineId } })]);
    if (!a || !b) throw new ApiError("not_found", "Medicine not found");
    if (a.genericName.toLowerCase() !== b.genericName.toLowerCase() || a.strength !== b.strength) throw new ApiError("validation_failed", "A substitute must have the same salt and strength");
    const s = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.substitution.create({ data: { medicineId: a.id, substituteMedicineId: b.id, noteTe: body.noteTe ?? null, noteEn: body.noteEn ?? null, approvedById: auth.userId } });
      await writeAudit(tx, metaOf(req), { action: "medicine.substitution.add", entity: "Substitution", entityId: row.id, after: snapshot({ from: a.id, to: b.id }) });
      return row;
    });
    await this.catalogueChanged();
    return { id: s.id, medicineId: s.medicineId, substituteMedicineId: s.substituteMedicineId };
  }

  async substitutesOf(medicineId: string) {
    const rows = await this.deps.db.substitution.findMany({ where: { medicineId }, include: { substitute: true } });
    const stock = await onHandMap(this.deps.db, rows.map((r) => r.substituteMedicineId), istToday(this.deps.now()));
    return { items: rows.map((r) => ({ ...medicineOut(r.substitute, stock.get(r.substituteMedicineId) ?? 0), noteTe: r.noteTe, noteEn: r.noteEn })) };
  }

  // ------------------------------------------------------------ stock

  async receive(req: FastifyRequest, auth: AuthContext, body: { medicineId: string; batchNo: string; expiryDate: string; qty: number; costPaise: number; mrpPaise: number }) {
    const m = await this.deps.db.medicine.findUnique({ where: { id: body.medicineId } });
    if (!m) throw new ApiError("not_found", "Medicine not found");
    const expiry = new Date(`${body.expiryDate}T00:00:00Z`);
    if (expiry <= istToday(this.deps.now())) throw new ApiError("validation_failed", "Expired stock cannot be received");
    const batch = await this.deps.db.$transaction(async (tx) => {
      const existing = await tx.stockBatch.findUnique({ where: { medicineId_batchNo: { medicineId: m.id, batchNo: body.batchNo } } });
      if (existing && existing.expiryDate.getTime() !== expiry.getTime()) throw new ApiError("conflict", "This batch number exists with a different expiry date");
      const b = existing
        ? await tx.stockBatch.update({ where: { id: existing.id }, data: { qty: { increment: body.qty } } })
        : await tx.stockBatch.create({ data: { medicineId: m.id, batchNo: body.batchNo, expiryDate: expiry, qty: body.qty, costPaise: body.costPaise, mrpPaise: body.mrpPaise, receivedAt: this.deps.now() } });
      await tx.stockMovement.create({ data: { medicineId: m.id, batchId: b.id, type: "receive", qtyDelta: body.qty, refType: "Receipt", reason: `received batch ${body.batchNo}`, actorUserId: auth.userId } });
      await writeAudit(tx, metaOf(req), { action: "stock.receive", entity: "StockBatch", entityId: b.id, after: snapshot({ medicineId: m.id, batchNo: body.batchNo, qty: body.qty }) });
      return b;
    });
    return { id: batch.id, batchNo: batch.batchNo, expiryDate: body.expiryDate, qty: batch.qty };
  }

  async adjust(req: FastifyRequest, auth: AuthContext, body: { batchId: string; qtyDelta: number; reason: string }) {
    const b = await this.deps.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string; qty: number; medicineId: string }[]>`SELECT id, qty, "medicineId" FROM "StockBatch" WHERE id = ${body.batchId} FOR UPDATE`;
      if (!row) throw new ApiError("not_found", "Batch not found");
      if (row.qty + body.qtyDelta < 0) throw new ApiError("validation_failed", `Only ${row.qty} in this batch; stock cannot go below zero`, { onHand: row.qty });
      const updated = await tx.stockBatch.update({ where: { id: row.id }, data: { qty: { increment: body.qtyDelta } } });
      await tx.stockMovement.create({ data: { medicineId: row.medicineId, batchId: row.id, type: "adjust", qtyDelta: body.qtyDelta, refType: "Adjustment", reason: body.reason, actorUserId: auth.userId } });
      await writeAudit(tx, metaOf(req), { action: "stock.adjust", entity: "StockBatch", entityId: row.id, before: snapshot({ qty: row.qty }), after: snapshot({ qty: updated.qty, reason: body.reason }) });
      await this.lowStockCheckTx(tx, row.medicineId);
      return updated;
    });
    return { id: b.id, qty: b.qty };
  }

  async batches(medicineId: string) {
    const rows = await this.deps.db.stockBatch.findMany({ where: { medicineId }, orderBy: { expiryDate: "asc" } });
    return { items: rows.map((b) => ({ id: b.id, batchNo: b.batchNo, expiryDate: b.expiryDate.toISOString().slice(0, 10), qty: b.qty, costPaise: b.costPaise, mrpPaise: b.mrpPaise })) };
  }

  async ledger(medicineId: string, limit: number) {
    const rows = await this.deps.db.stockMovement.findMany({ where: { medicineId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit });
    return { items: rows.map((r) => ({ id: r.id, batchId: r.batchId, type: r.type, qtyDelta: r.qtyDelta, refType: r.refType, refId: r.refId, reason: r.reason, createdAt: r.createdAt.toISOString() })) };
  }

  /** Emits stock.low when sellable stock is at or below the reorder level. Caller's transaction. */
  private async lowStockCheckTx(tx: Tx, medicineId: string) {
    const m = await tx.medicine.findUniqueOrThrow({ where: { id: medicineId }, select: { reorderLevel: true } });
    const onHand = (await onHandMap(tx, [medicineId], istToday(this.deps.now()))).get(medicineId) ?? 0;
    if (isLowStock(onHand, m.reorderLevel)) await emitEvent(tx, "stock.low", { type: "Medicine", id: medicineId }, { medicineId, onHand, reorderLevel: m.reorderLevel });
  }

  async lowStockReport() {
    const meds = await this.deps.db.medicine.findMany({ where: { status: "published" }, select: { id: true, sku: true, brandName: true, strength: true, reorderLevel: true } });
    const stock = await onHandMap(this.deps.db, meds.map((m) => m.id), istToday(this.deps.now()));
    return { items: meds.map((m) => ({ ...m, onHand: stock.get(m.id) ?? 0 })).filter((m) => isLowStock(m.onHand, m.reorderLevel)).sort((a, b) => a.onHand - b.onHand) };
  }

  async nearExpiryReport(days = 60) {
    const asOf = istToday(this.deps.now());
    const rows = await this.deps.db.stockBatch.findMany({ where: { qty: { gt: 0 }, expiryDate: { gte: asOf, lte: new Date(asOf.getTime() + days * 86_400_000) } }, include: { medicine: { select: { sku: true, brandName: true, strength: true } } }, orderBy: { expiryDate: "asc" } });
    return { items: rows.map((b) => ({ batchId: b.id, medicineId: b.medicineId, sku: b.medicine.sku, name: `${b.medicine.brandName} ${b.medicine.strength}`, batchNo: b.batchNo, expiryDate: b.expiryDate.toISOString().slice(0, 10), qty: b.qty })) };
  }

  // ------------------------------------------------------------ orders

  private async load(id: string): Promise<OrderRow> {
    const o = await this.deps.db.pharmacyOrder.findUnique({ where: { id }, include: orderInclude });
    if (!o) throw new ApiError("not_found", "Pharmacy order not found");
    return o;
  }

  async list(q: { cursor?: string; limit: number; status?: Prisma.PharmacyOrderWhereInput["status"] }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.deps.db.pharmacyOrder.findMany({ where: { AND: [afterCursor(c), q.status ? { status: q.status } : {}] }, include: orderInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows, q.limit);
    return { items: page.rows.map((o) => orderOut(o, false)), nextCursor: page.nextCursor };
  }

  async get(auth: AuthContext, id: string) {
    const o = await this.load(id);
    if (auth.permissions.has("pharmacy.order.read")) return orderOut(o, false);
    if (auth.roles.includes("patient") && (await this.reachable(auth)).has(o.patientId)) return orderOut(o, true); // the patient sees its own pick-up code
    throw new ApiError("not_found", "Pharmacy order not found");
  }

  async mine(auth: AuthContext) {
    const ids = await this.reachable(auth);
    const rows = await this.deps.db.pharmacyOrder.findMany({ where: { patientId: { in: [...ids] } }, include: orderInclude, orderBy: { createdAt: "desc" }, take: 50 });
    return { items: rows.map((o) => orderOut(o, true)) };
  }

  async verifyRx(req: FastifyRequest, auth: AuthContext, id: string, body: { approve: boolean; rejectReason?: string | null }) {
    const o = await this.load(id);
    if (o.status !== "rx_pending") throw new ApiError("conflict", `A ${o.status} order has no prescription waiting for verification`);
    if (o.source === "store" && !o.rxFileId && o.items.some((i) => i.medicine.rxRequired)) throw new ApiError("conflict", "No prescription was uploaded for this order");
    // A store order paid online goes back to "paid" once the prescription is approved.
    const so = o.storeOrderId ? await this.deps.db.storeOrder.findUnique({ where: { id: o.storeOrderId }, select: { payMode: true, status: true } }) : null;
    // Online store orders are paid only after verification: approved -> awaiting_payment.
    const next = !body.approve ? "rx_rejected" : so?.payMode === "online" ? (so.status === "confirmed" ? "paid" : "awaiting_payment") : "rx_verified";
    await this.deps.db.$transaction(async (tx) => {
      const n = await tx.pharmacyOrder.updateMany({ where: { id, status: "rx_pending" }, data: { status: next, verifiedById: auth.userId, verifiedAt: this.deps.now(), rejectReason: body.approve ? null : (body.rejectReason ?? null) } });
      if (n.count !== 1) throw new ApiError("conflict", "The order changed meanwhile");
      await writeAudit(tx, metaOf(req), { action: body.approve ? "pharmacy.rx.verify" : "pharmacy.rx.reject", entity: "PharmacyOrder", entityId: id, after: snapshot({ status: next, reason: body.rejectReason ?? null }) });
    });
    return orderOut(await this.load(id), false);
  }

  async substitute(req: FastifyRequest, id: string, body: { itemId: string; substituteMedicineId: string }) {
    const o = await this.load(id);
    if (!["rx_pending", "rx_verified"].includes(o.status) || o.source === "store") throw new ApiError("conflict", "Substitutes can only be made before the order is billed (prescription and counter orders)");
    const item = o.items.find((i) => i.id === body.itemId);
    if (!item) throw new ApiError("not_found", "Item not found");
    const allowed = await this.deps.db.substitution.findUnique({ where: { medicineId_substituteMedicineId: { medicineId: item.medicineId, substituteMedicineId: body.substituteMedicineId } } });
    if (!allowed) throw new ApiError("validation_failed", "That medicine is not an approved substitute");
    const sub = await this.deps.db.medicine.findUniqueOrThrow({ where: { id: body.substituteMedicineId } });
    await this.deps.db.$transaction(async (tx) => {
      await tx.pharmacyOrderItem.update({ where: { id: item.id }, data: { medicineId: sub.id, substitutedFromMedicineId: item.substitutedFromMedicineId ?? item.medicineId, ...splitMrp(sub.mrpPaise, sub.gstRateBp) } });
      await writeAudit(tx, metaOf(req), { action: "pharmacy.substitute", entity: "PharmacyOrderItem", entityId: item.id, before: snapshot({ medicineId: item.medicineId }), after: snapshot({ medicineId: sub.id }) });
    });
    return orderOut(await this.load(id), false);
  }

  /** An online store order is prepared and handed over only once its bill is paid. */
  private async assertPaidIfOnline(o: { storeOrderId: string | null }) {
    if (!o.storeOrderId) return;
    const so = await this.deps.db.storeOrder.findUniqueOrThrow({ where: { id: o.storeOrderId }, select: { payMode: true, status: true } });
    if (so.payMode === "online" && so.status !== "confirmed" && so.status !== "completed") throw new ApiError("conflict", "This online order is not paid yet");
  }

  /** Stock is checked, the pick-up code minted, and prescription orders are billed. */
  async ready(req: FastifyRequest, id: string) {
    const o = await this.load(id);
    if (!["rx_verified", "paid"].includes(o.status)) throw new ApiError("conflict", `A ${o.status} order cannot be made ready`);
    await this.assertPaidIfOnline(o);
    const asOf = istToday(this.deps.now());
    const stock = await onHandMap(this.deps.db, o.items.map((i) => i.medicineId), asOf);
    const short = o.items.filter((i) => (stock.get(i.medicineId) ?? 0) < i.qty);
    if (short.length) throw new ApiError("conflict", "Not enough stock for some items", { items: short.map((i) => ({ itemId: i.id, medicineId: i.medicineId, onHand: stock.get(i.medicineId) ?? 0, wanted: i.qty })) });
    await this.deps.db.$transaction(async (tx) => {
      let code = "";
      for (let i = 0; i < 5 && !code; i++) {
        const c = pickupCode((n) => randomInt(n));
        if (!(await tx.pharmacyOrder.findUnique({ where: { pickupCode: c }, select: { id: true } }))) code = c;
      }
      if (!code) throw new ApiError("conflict", "Please retry");
      const n = await tx.pharmacyOrder.updateMany({ where: { id, status: o.status }, data: { status: "ready", pickupCode: code, readyAt: this.deps.now() } });
      if (n.count !== 1) throw new ApiError("conflict", "The order changed meanwhile");
      // Store orders were billed at checkout. Prescription and counter orders are billed now.
      if (o.source !== "store") {
        const visitId = o.prescriptionId ? (await tx.prescription.findUnique({ where: { id: o.prescriptionId }, select: { visitId: true } }))?.visitId : null;
        const billId = visitId ? await billForVisitTx(tx, this.deps, { id: visitId, patientId: o.patientId }) : await openBillTx(tx, this.deps, { patientId: o.patientId, source: "pharmacy" });
        await addLinesTx(tx, billId, o.items.map((i) => ({ type: "medicine" as const, description: `${i.medicine.brandName} ${i.medicine.strength}`, refType: "PharmacyOrderItem", refId: i.id, qty: i.qty, unitPricePaise: i.unitPricePaise, gstPaise: i.gstPaise })));
      }
      await writeAudit(tx, metaOf(req), { action: "pharmacy.ready", entity: "PharmacyOrder", entityId: id, after: snapshot({ items: o.items.length }) });
      await emitEvent(tx, "pharmacy.order.ready", { type: "PharmacyOrder", id }, { pharmacyOrderId: id, patientId: o.patientId });
    });
    return orderOut(await this.load(id), false);
  }

  /** Hands the medicines over against the pick-up code: FEFO sale movements, never negative. */
  async collect(req: FastifyRequest, auth: AuthContext, id: string, code: string) {
    const o = await this.load(id);
    if (o.status !== "ready") throw new ApiError("conflict", `A ${o.status} order cannot be collected`);
    await this.assertPaidIfOnline(o);
    if (o.pickupCode !== code) {
      await writeAudit(this.deps.db, metaOf(req), { action: "pharmacy.collect.wrong_code", entity: "PharmacyOrder", entityId: id });
      throw new ApiError("validation_failed", "The pick-up code does not match");
    }
    const asOf = istToday(this.deps.now());
    await this.deps.db.$transaction(async (tx) => {
      const n = await tx.pharmacyOrder.updateMany({ where: { id, status: "ready", pickupCode: code }, data: { status: "collected", collectedAt: this.deps.now() } });
      if (n.count !== 1) throw new ApiError("conflict", "The order changed meanwhile");
      const medIds = [...new Set(o.items.map((i) => i.medicineId))].sort();
      for (const medicineId of medIds) {
        // Lock this medicine's batches (fixed order across medicines: no deadlocks between sales).
        const batches = await tx.$queryRaw<{ id: string; batchNo: string; expiryDate: Date; qty: number }[]>`SELECT id, "batchNo", "expiryDate", qty FROM "StockBatch" WHERE "medicineId" = ${medicineId} ORDER BY id FOR UPDATE`;
        const wanted = o.items.filter((i) => i.medicineId === medicineId).reduce((a, i) => a + i.qty, 0);
        const alloc = allocateFefo(batches, wanted, asOf);
        if (!alloc) throw new ApiError("conflict", "Not enough stock to hand over this order", { medicineId, wanted });
        for (const a of alloc) {
          await tx.stockBatch.update({ where: { id: a.batchId }, data: { qty: { decrement: a.qty } } });
          await tx.stockMovement.create({ data: { medicineId, batchId: a.batchId, type: "sale", qtyDelta: -a.qty, refType: "PharmacyOrder", refId: id, actorUserId: auth.userId } });
        }
        await this.lowStockCheckTx(tx, medicineId);
      }
      if (o.storeOrderId) await tx.storeOrder.updateMany({ where: { id: o.storeOrderId }, data: { status: "completed" } });
      const amount = o.items.reduce((a, i) => a + i.qty * (i.unitPricePaise + i.gstPaise), 0);
      await writeAudit(tx, metaOf(req), { action: "pharmacy.collect", entity: "PharmacyOrder", entityId: id, after: snapshot({ amountPaise: amount }) });
      await emitEvent(tx, "pharmacy.order.collected", { type: "PharmacyOrder", id }, { pharmacyOrderId: id, patientId: o.patientId, amountPaise: amount });
    });
    return orderOut(await this.load(id), false);
  }
}

/** Near-expiry scan (worker job, also callable on demand): one stock.near_expiry event per batch. */
export async function scanNearExpiry(db: Deps["db"], now: Date, days = 60): Promise<number> {
  const asOf = istToday(now);
  const batches = await db.stockBatch.findMany({ where: { qty: { gt: 0 }, expiryDate: { gte: asOf, lte: new Date(asOf.getTime() + days * 86_400_000) } } });
  let emitted = 0;
  for (const b of batches) {
    if (!isNearExpiry(b, asOf, days)) continue;
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`nearexpiry:${b.id}`}))`;
      const seen = await tx.outboxEvent.findFirst({ where: { type: "stock.near_expiry", aggregateId: b.id }, select: { id: true } });
      if (seen) return;
      await emitEvent(tx, "stock.near_expiry", { type: "StockBatch", id: b.id }, { batchId: b.id, medicineId: b.medicineId, expiryDate: b.expiryDate.toISOString().slice(0, 10), qty: b.qty });
      emitted++;
    });
  }
  return emitted;
}
