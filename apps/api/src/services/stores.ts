/**
 * Book Test and Pharmacy stores: server-side carts and checkout.
 *
 * Carts live on the server, one active cart per owner and store: a signed-in account owns its
 * cart; an anonymous visitor owns one through an httpOnly cookie (only its SHA-256 is stored).
 * When a visitor signs in, the anonymous cart is merged into the account's cart.
 *
 * Checkout (signed-in patient account) creates, in one transaction: the StoreOrder, its
 * LabOrder or PharmacyOrder, a Bill with its lines, and (online) a payment intent; the
 * webhook confirms payment. Pay-at-counter orders go straight to the lab / pharmacy queue.
 * The pharmacy store sells online only while ENABLE_ONLINE_PHARMACY is on; when it is off, it
 * works as "Reserve for pick-up" (pay at the counter).
 */
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { splitMrp } from "../domain/billing.ts";
import { ApiError } from "../errors.ts";
import type { BillingService } from "./billing.ts";
import { flagEnabled } from "./flags.ts";
import { addLinesTx, docNo, openBillTx } from "./ledger.ts";

type Kind = "lab" | "pharmacy";
type Owner = { userId: string } | { sessionKey: string };

const cartInclude = {
  items: {
    include: {
      labTest: { select: { id: true, nameEn: true, nameTe: true, pricePaise: true, status: true } },
      package: { select: { id: true, nameEn: true, nameTe: true, pricePaise: true, status: true } },
      medicine: { select: { id: true, brandName: true, brandNameTe: true, strength: true, mrpPaise: true, gstRateBp: true, rxRequired: true, status: true } },
    },
    orderBy: { addedAt: "asc" },
  },
} satisfies Prisma.CartInclude;
type CartRow = Prisma.CartGetPayload<{ include: typeof cartInclude }>;

function priced(i: CartRow["items"][number]) {
  if (i.labTest) return { name: i.labTest.nameEn, nameTe: i.labTest.nameTe, unitPricePaise: i.labTest.pricePaise, gstPaise: 0, rxRequired: false, available: i.labTest.status === "published" };
  if (i.package) return { name: i.package.nameEn, nameTe: i.package.nameTe, unitPricePaise: i.package.pricePaise, gstPaise: 0, rxRequired: false, available: i.package.status === "published" };
  const m = i.medicine!;
  return { name: `${m.brandName} ${m.strength}`, nameTe: m.brandNameTe, ...splitMrp(m.mrpPaise, m.gstRateBp), rxRequired: m.rxRequired, available: m.status === "published" };
}

function cartOut(c: CartRow | null, kind: Kind) {
  const items = (c?.items ?? []).map((i) => ({ id: i.id, labTestId: i.labTestId, packageId: i.packageId, medicineId: i.medicineId, qty: i.qty, ...priced(i) }));
  return { id: c?.id ?? null, kind, items, totalPaise: items.reduce((a, i) => a + i.qty * (i.unitPricePaise + i.gstPaise), 0), rxRequired: items.some((i) => i.rxRequired) };
}

const ownerWhere = (o: Owner, kind: Kind): Prisma.CartWhereInput => ({ ...o, kind, isActive: true });

/**
 * Book Test collection times. Setting "store.labSlots" (admin) overrides any of these MOCK
 * defaults: first and last start (minutes after IST midnight), the step, places per time, and
 * how many days ahead (today included) can be booked.
 */
interface LabSlotRules {
  firstMinute: number;
  lastMinute: number;
  stepMinutes: number;
  capacity: number;
  days: number;
}
const LAB_SLOT_DEFAULTS: LabSlotRules = { firstMinute: 7 * 60, lastMinute: 20 * 60 + 30, stepMinutes: 30, capacity: 6, days: 7 };
const IST_MS = 5.5 * 3600_000;
const istDay = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
const addDay = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const atIst = (date: string, minute: number) => new Date(Date.parse(`${date}T00:00:00Z`) - IST_MS + minute * 60_000);
/** Lab orders that hold a place at their collection time. */
const HOLDS_PLACE: Prisma.LabOrderWhereInput = { status: { not: "cancelled" } };

export class StoreService {
  constructor(
    private readonly deps: Deps,
    private readonly billing: BillingService,
    private readonly reachable: (auth: AuthContext) => Promise<Set<string>>,
  ) {}

  /**
   * ENABLE_ONLINE_PHARMACY off (the default, ASSUMPTIONS #23) means "Reserve for pick-up": the cart
   * and checkout work, but only with payMode "counter" (no online sale). Rx verification applies either way.
   */
  private async assertOpen(kind: Kind, payMode?: "online" | "counter") {
    if (kind !== "pharmacy" || payMode !== "online") return;
    if (!(await flagEnabled(this.deps, "ENABLE_ONLINE_PHARMACY"))) throw new ApiError("conflict", "Online sale of medicines is off: reserve for pick-up and pay at the pharmacy counter (payMode \"counter\")");
  }

  private find(o: Owner, kind: Kind) {
    return this.deps.db.cart.findFirst({ where: ownerWhere(o, kind), include: cartInclude });
  }

  /** Moves an anonymous cart into the account's cart (called on any signed-in cart access). */
  private async merge(userId: string, sessionKey: string | null, kind: Kind) {
    if (!sessionKey) return;
    const anon = await this.deps.db.cart.findFirst({ where: ownerWhere({ sessionKey }, kind), include: { items: true } });
    if (!anon) return;
    await this.deps.db.$transaction(async (tx) => {
      const mine = (await tx.cart.findFirst({ where: ownerWhere({ userId }, kind) })) ?? (await tx.cart.create({ data: { kind, userId } }));
      for (const i of anon.items) await tx.cartItem.create({ data: { cartId: mine.id, labTestId: i.labTestId, packageId: i.packageId, medicineId: i.medicineId, qty: i.qty } });
      await tx.cart.update({ where: { id: anon.id }, data: { status: "abandoned", isActive: null } });
    });
  }

  private owner(auth: AuthContext | null, sessionKey: string | null): Owner {
    if (auth) return { userId: auth.userId };
    if (!sessionKey) throw new ApiError("bad_request", "No cart session");
    return { sessionKey };
  }

  async get(auth: AuthContext | null, sessionKey: string | null, kind: Kind) {
    await this.assertOpen(kind);
    if (auth) await this.merge(auth.userId, sessionKey, kind);
    if (!auth && !sessionKey) return cartOut(null, kind);
    return cartOut(await this.find(this.owner(auth, sessionKey), kind), kind);
  }

  async addItem(auth: AuthContext | null, sessionKey: string | null, kind: Kind, body: { labTestId?: string | null; packageId?: string | null; medicineId?: string | null; qty: number }) {
    await this.assertOpen(kind);
    if (kind === "lab" ? Boolean(body.medicineId) : Boolean(body.labTestId || body.packageId)) throw new ApiError("validation_failed", `That item does not belong in the ${kind} store`);
    const exists = body.labTestId
      ? await this.deps.db.labTest.findFirst({ where: { id: body.labTestId, status: "published" }, select: { id: true } })
      : body.packageId
        ? await this.deps.db.package.findFirst({ where: { id: body.packageId, status: "published" }, select: { id: true } })
        : await this.deps.db.medicine.findFirst({ where: { id: body.medicineId!, status: "published" }, select: { id: true } });
    if (!exists) throw new ApiError("not_found", "Item not found");
    if (auth) await this.merge(auth.userId, sessionKey, kind);
    const o = this.owner(auth, sessionKey);
    const id = await this.deps.db.$transaction(async (tx) => {
      const cart = (await tx.cart.findFirst({ where: ownerWhere(o, kind) })) ?? (await tx.cart.create({ data: { kind, ...o } }));
      const same = await tx.cartItem.findFirst({ where: { cartId: cart.id, labTestId: body.labTestId ?? null, packageId: body.packageId ?? null, medicineId: body.medicineId ?? null } });
      if (same) await tx.cartItem.update({ where: { id: same.id }, data: { qty: kind === "lab" ? 1 : Math.min(100, same.qty + body.qty) } });
      else {
        if ((await tx.cartItem.count({ where: { cartId: cart.id } })) >= 50) throw new ApiError("conflict", "The cart is full");
        await tx.cartItem.create({ data: { cartId: cart.id, labTestId: body.labTestId ?? null, packageId: body.packageId ?? null, medicineId: body.medicineId ?? null, qty: kind === "lab" ? 1 : body.qty } });
      }
      return cart.id;
    });
    return cartOut(await this.deps.db.cart.findUnique({ where: { id }, include: cartInclude }), kind);
  }

  /** Sets one line's quantity in a single update (no remove-then-add window). Tests stay at 1. */
  async setQty(auth: AuthContext | null, sessionKey: string | null, kind: Kind, itemId: string, qty: number) {
    if (kind === "lab" && qty !== 1) throw new ApiError("validation_failed", "A test or package is booked once (qty 1)", { field: "qty" });
    if (!auth && !sessionKey) throw new ApiError("validation_failed", "No cart session", { field: "cart" });
    const cart = await this.find(this.owner(auth, sessionKey), kind);
    const n = cart ? await this.deps.db.cartItem.updateMany({ where: { id: itemId, cartId: cart.id }, data: { qty } }) : { count: 0 };
    if (n.count !== 1) throw new ApiError("not_found", "Item not found");
    return cartOut(await this.find(this.owner(auth, sessionKey), kind), kind);
  }

  private async slotRules(): Promise<LabSlotRules> {
    const s = await this.deps.db.setting.findUnique({ where: { key: "store.labSlots" } });
    const v = s && !s.encrypted && s.value && typeof s.value === "object" ? (s.value as Partial<LabSlotRules>) : {};
    const r = { ...LAB_SLOT_DEFAULTS };
    for (const k of Object.keys(r) as (keyof LabSlotRules)[]) if (Number.isInteger(v[k]) && v[k]! > 0) r[k] = v[k]!;
    return r;
  }

  /** One IST day of collection times with the places left; empty outside the booking window. */
  async labSlots(date: string) {
    const rules = await this.slotRules();
    const now = this.deps.now();
    const firstDate = istDay(now);
    const lastDate = addDay(firstDate, rules.days - 1);
    if (date < firstDate || date > lastDate) return { date, firstDate, lastDate, slots: [] };
    const starts: Date[] = [];
    for (let m = rules.firstMinute; m <= rules.lastMinute; m += rules.stepMinutes) {
      const at = atIst(date, m);
      if (at > now) starts.push(at);
    }
    const taken = starts.length ? await this.deps.db.labOrder.groupBy({ by: ["slotStart"], where: { ...HOLDS_PLACE, slotStart: { in: starts } }, _count: { _all: true } }) : [];
    const used = new Map(taken.map((t) => [t.slotStart!.getTime(), t._count._all]));
    return { date, firstDate, lastDate, slots: starts.map((s) => ({ start: s.toISOString(), free: Math.max(0, rules.capacity - (used.get(s.getTime()) ?? 0)) })) };
  }

  /** A lab checkout's collection time must be on the grid, in the future and inside the window. */
  private async assertSlot(slotStart: Date | null) {
    const bad = (why: string) => new ApiError("validation_failed", `Pick a lab time: ${why}`, { field: "slotStart" });
    if (!slotStart || Number.isNaN(slotStart.getTime())) throw bad("slotStart is required");
    const rules = await this.slotRules();
    const day = istDay(slotStart);
    const minute = Math.round((slotStart.getTime() - atIst(day, 0).getTime()) / 60_000);
    const onGrid = minute >= rules.firstMinute && minute <= rules.lastMinute && (minute - rules.firstMinute) % rules.stepMinutes === 0 && slotStart.getUTCSeconds() === 0 && slotStart.getUTCMilliseconds() === 0;
    if (!onGrid) throw bad("not one of the lab's collection times");
    const first = istDay(this.deps.now());
    if (slotStart <= this.deps.now() || day > addDay(first, rules.days - 1)) throw bad("outside the booking window");
    return rules;
  }

  async removeItem(auth: AuthContext | null, sessionKey: string | null, kind: Kind, itemId: string) {
    const cart = await this.find(this.owner(auth, sessionKey), kind);
    const n = cart ? await this.deps.db.cartItem.deleteMany({ where: { id: itemId, cartId: cart.id } }) : { count: 0 };
    if (n.count !== 1) throw new ApiError("not_found", "Item not found");
    return cartOut(await this.find(this.owner(auth, sessionKey), kind), kind);
  }

  async checkout(req: FastifyRequest, auth: AuthContext, kind: Kind, body: { payMode: "online" | "counter"; patientId?: string; slotStart?: string | null; rxFileId?: string | null; contactName?: string; contactEmail?: string | null }) {
    await this.assertOpen(kind, body.payMode);
    // Book Test: the contact's full name is required (format checked by the contract), the email optional.
    if (kind === "lab" && !body.contactName) throw new ApiError("validation_failed", "Enter the full name (contactName)");
    const patientId = body.patientId ?? auth.patientId;
    if (!patientId) throw new ApiError("validation_failed", "Register as a patient first (patientId)");
    if (!(await this.reachable(auth)).has(patientId)) throw new ApiError("not_found", "Patient not found");
    const cart = await this.find({ userId: auth.userId }, kind);
    const view = cartOut(cart, kind);
    if (!cart || !view.items.length) throw new ApiError("conflict", "The cart is empty");
    if (view.items.some((i) => !i.available)) throw new ApiError("conflict", "Some items are no longer available; remove them first");
    const slotStart = kind === "lab" && body.slotStart ? new Date(body.slotStart) : null;
    const rules = kind === "lab" ? await this.assertSlot(slotStart) : null;
    if (kind === "pharmacy" && view.rxRequired && !body.rxFileId) throw new ApiError("validation_failed", "Some medicines need a prescription: upload it and send rxFileId");
    // Medicines: the prescription. Tests: the doctor's test slip, optional. Either way it must be the account's own upload.
    const rxFileId = body.rxFileId && (kind === "lab" || view.rxRequired) ? body.rxFileId : null;
    if (rxFileId) {
      const f = await this.deps.db.fileObject.findUnique({ where: { id: rxFileId } });
      if (!f || f.deletedAt || f.ownerUserId !== auth.userId || f.purpose !== "prescription" || !f.uploadedAt) throw new ApiError("not_found", "Prescription file not found");
    }

    // The contact mobile is the account's OTP-verified number, never a typed one.
    const contact = kind === "lab" ? { contactName: body.contactName!, contactEmail: body.contactEmail ?? null, contactMobile: (await this.deps.db.user.findUnique({ where: { id: auth.userId }, select: { mobile: true } }))?.mobile ?? null } : {};

    const created = await this.deps.db.$transaction(async (tx) => {
      const n = await tx.cart.updateMany({ where: { id: cart.id, isActive: true }, data: { status: "converted", isActive: null } });
      if (n.count !== 1) throw new ApiError("conflict", "This cart was already checked out");
      if (slotStart && rules) {
        // One checkout at a time per collection time, so two people cannot take the last place.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`lab-slot:${slotStart.toISOString()}`}))`;
        if ((await tx.labOrder.count({ where: { ...HOLDS_PLACE, slotStart } })) >= rules.capacity) throw new ApiError("conflict", "That lab time is full: pick another time", { reason: "slot_full" });
      }
      const so =await tx.storeOrder.create({ data: { orderNo: docNo(kind === "lab" ? "T" : "M", this.deps.now()), kind, patientId, cartId: cart.id, payMode: body.payMode, status: body.payMode === "online" ? "awaiting_payment" : "confirmed", totalPaise: view.totalPaise, slotStart, ...contact } });
      const billId = await openBillTx(tx, this.deps, { patientId, storeOrderId: so.id, source: `store.${kind}` });
      if (kind === "lab") {
        const lo = await tx.labOrder.create({ data: { orderNo: docNo("L", this.deps.now()), patientId, source: "store", storeOrderId: so.id, slotStart, rxFileId, status: body.payMode === "online" ? "awaiting_payment" : "scheduled" } });
        for (const i of cart.items) {
          const p = priced(i);
          const item = await tx.labOrderItem.create({ data: { labOrderId: lo.id, labTestId: i.labTestId, packageId: i.packageId, pricePaise: p.unitPricePaise } });
          await addLinesTx(tx, billId, [{ type: i.labTestId ? "test" : "package", description: `${i.labTestId ? "Test" : "Package"}: ${p.name}`, refType: "LabOrderItem", refId: item.id, qty: 1, unitPricePaise: p.unitPricePaise, gstPaise: 0 }]);
        }
        await emitEvent(tx, "order.lab.created", { type: "LabOrder", id: lo.id }, { labOrderId: lo.id, patientId, source: "store", items: cart.items.length });
      } else {
        const status = view.rxRequired ? "rx_pending" : body.payMode === "online" ? "awaiting_payment" : "rx_verified";
        const po = await tx.pharmacyOrder.create({ data: { orderNo: docNo("P", this.deps.now()), patientId, source: "store", storeOrderId: so.id, rxFileId, status } });
        for (const i of cart.items) {
          const p = priced(i);
          const item = await tx.pharmacyOrderItem.create({ data: { orderId: po.id, medicineId: i.medicineId!, qty: i.qty, unitPricePaise: p.unitPricePaise, gstPaise: p.gstPaise } });
          await addLinesTx(tx, billId, [{ type: "medicine", description: p.name, refType: "PharmacyOrderItem", refId: item.id, qty: i.qty, unitPricePaise: p.unitPricePaise, gstPaise: p.gstPaise }]);
        }
        await emitEvent(tx, "order.pharmacy.created", { type: "PharmacyOrder", id: po.id }, { pharmacyOrderId: po.id, patientId, source: "store", items: cart.items.length });
      }
      await writeAudit(tx, metaOf(req), { action: "store.checkout", entity: "StoreOrder", entityId: so.id, after: snapshot({ kind, payMode: body.payMode, totalPaise: view.totalPaise, items: cart.items.length }) });
      await emitEvent(tx, "store.order.created", { type: "StoreOrder", id: so.id }, { storeOrderId: so.id, kind, patientId, totalPaise: view.totalPaise, payMode: body.payMode });
      return { storeOrderId: so.id, billId, orderNo: so.orderNo };
    });
    // Rx medicines: the pharmacist verifies first; the patient pays after (POST /v1/payments/intents).
    const payNow = body.payMode === "online" && view.totalPaise > 0 && !(kind === "pharmacy" && view.rxRequired);
    const intent = payNow ? await this.billing.intentFor(req, { billId: created.billId, storeOrderId: created.storeOrderId, amountPaise: view.totalPaise, receipt: created.orderNo }) : null;
    return { ...(await this.track(auth, created.storeOrderId)), intent };
  }

  async track(auth: AuthContext, id: string) {
    const so = await this.deps.db.storeOrder.findUnique({ where: { id }, include: { labOrders: { select: { id: true, orderNo: true, status: true } }, pharmacyOrders: { select: { id: true, orderNo: true, status: true, pickupCode: true } }, bills: { select: { id: true, billNo: true, status: true, totalPaise: true, paidPaise: true } } } });
    if (!so) throw new ApiError("not_found", "Order not found");
    const staff = auth.permissions.has("bill.read") || auth.permissions.has("pharmacy.order.read") || auth.permissions.has("labreport.read");
    if (!staff && !(auth.roles.includes("patient") && (await this.reachable(auth)).has(so.patientId))) throw new ApiError("not_found", "Order not found");
    return {
      id: so.id,
      orderNo: so.orderNo,
      kind: so.kind,
      patientId: so.patientId,
      payMode: so.payMode,
      status: so.status,
      totalPaise: so.totalPaise,
      slotStart: so.slotStart?.toISOString() ?? null,
      contactName: so.contactName,
      contactMobile: so.contactMobile,
      contactEmail: so.contactEmail,
      createdAt: so.createdAt.toISOString(),
      labOrders: so.labOrders,
      pharmacyOrders: so.pharmacyOrders.map((p) => ({ ...p, pickupCode: staff ? null : p.pickupCode })),
      bills: so.bills,
    };
  }
}
