/**
 * Billing and payments: bills and lines, counter payments, online payment intents, the signed
 * gateway webhook, refunds, receipts (PDF), scheme claims, the daily cash close, CSV export.
 *
 * Online payments: the API creates an intent with the provider and only the WEBHOOK marks it
 * paid. Webhook safety:
 *   - HMAC-SHA256 of the raw body must match the signature header (else 401, nothing stored);
 *   - replay protection: WebhookEvent is unique on (provider, providerEventId), so a duplicate
 *     delivery inserts nothing and pays nothing;
 *   - the intent moves created|pending -> succeeded with a conditional update, inside the same
 *     transaction as the Payment, so two different events for one intent cannot both pay;
 *   - the amount must equal the intent amount.
 */
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { paymentStatusAfterRefund, refundRefusal } from "../domain/billing.ts";
import { addDays, istDayStartUtc } from "../domain/slots.ts";
import { ApiError } from "../errors.ts";
import { flagEnabled } from "./flags.ts";
import { afterCursor, decodeCursor, pageResult } from "../lib/cursor.ts";
import { RefundDeclinedError, type MockProvider } from "../lib/payments.ts";
import { textPdf } from "../lib/pdf.ts";
import { denied } from "../plugins/auth.ts";
import { addLinesTx, billInclude, billOut, lockBill, recalcBillTx, recordPaymentTx } from "./ledger.ts";

type Tx = Prisma.TransactionClient;
const rupees = (p: number) => `Rs. ${(p / 100).toFixed(2)}`;
const METHOD = (m: string | null): "upi" | "card" | "netbanking" => (m === "card" ? "card" : m === "netbanking" ? "netbanking" : "upi");

export class BillingService {
  constructor(
    private readonly deps: Deps,
    private readonly reachable: (auth: AuthContext) => Promise<Set<string>>,
  ) {}

  private async loadBill(id: string) {
    const b = await this.deps.db.bill.findUnique({ where: { id }, include: billInclude });
    if (!b) throw new ApiError("not_found", "Bill not found");
    return b;
  }

  /** Staff with bill.read, or the patient account the bill belongs to. Others: not found. */
  private async assertBillAccess(auth: AuthContext, patientId: string) {
    if (auth.permissions.has("bill.read")) return;
    if (auth.roles.includes("patient") && (await this.reachable(auth)).has(patientId)) return;
    throw new ApiError("not_found", "Bill not found");
  }

  async list(q: { cursor?: string; limit: number; status?: Prisma.BillWhereInput["status"]; patientId?: string }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.deps.db.bill.findMany({ where: { AND: [afterCursor(c), q.status ? { status: q.status } : {}, q.patientId ? { patientId: q.patientId } : {}] }, include: billInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows, q.limit);
    return { items: page.rows.map(billOut), nextCursor: page.nextCursor };
  }

  async get(auth: AuthContext, id: string) {
    const b = await this.loadBill(id);
    await this.assertBillAccess(auth, b.patientId);
    return billOut(b);
  }

  async mine(auth: AuthContext) {
    const ids = await this.reachable(auth);
    const rows = await this.deps.db.bill.findMany({ where: { patientId: { in: [...ids] } }, include: billInclude, orderBy: { createdAt: "desc" }, take: 50 });
    return { items: rows.map(billOut) };
  }

  async addLine(req: FastifyRequest, id: string, line: { type: "consultation" | "test" | "medicine" | "package" | "other"; description: string; qty: number; unitPricePaise: number; gstPaise: number }) {
    await this.loadBill(id);
    await this.deps.db.$transaction(async (tx) => {
      await addLinesTx(tx, id, [{ ...line, refType: "Manual", refId: null }]);
      await writeAudit(tx, metaOf(req), { action: "bill.line.add", entity: "Bill", entityId: id, after: snapshot(line) });
    });
    return billOut(await this.loadBill(id));
  }

  async counterPayment(req: FastifyRequest, auth: AuthContext, id: string, body: { method: "cash" | "counter" | "upi" | "card" | "scheme"; amountPaise: number; counter: string }) {
    await this.loadBill(id);
    const r = await this.deps.db.$transaction(async (tx) => {
      const p = await recordPaymentTx(tx, { billId: id, amountPaise: body.amountPaise, method: body.method, receivedById: auth.userId, counter: body.counter });
      await this.afterBillPaidTx(tx, id);
      await writeAudit(tx, metaOf(req), { action: "payment.record", entity: "Payment", entityId: p.paymentId, after: snapshot({ billId: id, method: body.method, amountPaise: body.amountPaise, counter: body.counter, receiptNo: p.receiptNo }) });
      return p;
    });
    return { ...billOut(await this.loadBill(id)), receiptNo: r.receiptNo, paymentId: r.paymentId };
  }

  // ------------------------------------------------------------ online payments

  async createIntent(req: FastifyRequest, auth: AuthContext, billId: string) {
    const b = await this.loadBill(billId);
    if (!auth.permissions.has("payment.record")) await this.assertBillAccess(auth, b.patientId);
    const due = Math.min(Math.max(0, b.totalPaise - b.discountPaise - (b.paidPaise - b.refundedPaise)), b.totalPaise - b.discountPaise - b.paidPaise);
    if (due <= 0) throw new ApiError("conflict", "Nothing is due on this bill");
    await assertPayableNow(this.deps.db, b.storeOrderId);
    if (b.storeOrderId) {
      // "Reserve for pick-up" mode: medicines are paid at the counter only.
      const so = await this.deps.db.storeOrder.findUnique({ where: { id: b.storeOrderId }, select: { kind: true } });
      if (so?.kind === "pharmacy" && !(await flagEnabled(this.deps, "ENABLE_ONLINE_PHARMACY"))) throw new ApiError("conflict", "Online payment for medicines is off: pay at the pharmacy counter");
    }
    return this.intentFor(req, { billId, storeOrderId: b.storeOrderId, amountPaise: due, receipt: b.billNo });
  }

  /** Reuses a live intent for the same amount; otherwise creates one with the provider. */
  async intentFor(req: FastifyRequest | null, a: { billId: string; storeOrderId: string | null; amountPaise: number; receipt: string }) {
    const now = this.deps.now();
    const live = await this.deps.db.paymentIntent.findFirst({ where: { billId: a.billId, status: { in: ["created", "pending"] }, amountPaise: a.amountPaise, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } });
    if (live) return this.intentOut(live, null);
    const idempotencyKey = `bill:${a.billId}:${a.amountPaise}:${now.getTime()}`;
    const order = await this.deps.payments.createOrder({ amountPaise: a.amountPaise, receipt: a.receipt, idempotencyKey });
    const intent = await this.deps.db.$transaction(async (tx) => {
      const i = await tx.paymentIntent.create({ data: { billId: a.billId, storeOrderId: a.storeOrderId, provider: this.deps.payments.name, providerRef: order.providerRef, amountPaise: a.amountPaise, status: "pending", idempotencyKey, expiresAt: new Date(now.getTime() + this.deps.config.intentTtlSec * 1000) } });
      if (req) await writeAudit(tx, metaOf(req), { action: "payment.intent.create", entity: "PaymentIntent", entityId: i.id, after: snapshot({ billId: a.billId, amountPaise: a.amountPaise, provider: i.provider }) });
      return i;
    });
    return this.intentOut(intent, order.checkout);
  }

  private intentOut(i: Prisma.PaymentIntentGetPayload<object>, checkout: Record<string, unknown> | null) {
    return { id: i.id, billId: i.billId, storeOrderId: i.storeOrderId, provider: i.provider, providerRef: i.providerRef, amountPaise: i.amountPaise, status: i.status, expiresAt: i.expiresAt?.toISOString() ?? null, checkout: checkout ?? { provider: i.provider, orderId: i.providerRef, amountPaise: i.amountPaise } };
  }

  async getIntent(auth: AuthContext, id: string) {
    const i = await this.deps.db.paymentIntent.findUnique({ where: { id }, include: { bill: { select: { patientId: true } } } });
    if (!i?.bill) throw new ApiError("not_found", "Payment not found");
    if (!auth.permissions.has("payment.record")) await this.assertBillAccess(auth, i.bill.patientId).catch(() => {
      throw new ApiError("not_found", "Payment not found");
    });
    return this.intentOut(i, null);
  }

  /**
   * Dev/demo only (mock provider, never in production): what the payer's "Pay" button does in
   * the mock checkout. It produces the signed webhook the mock gateway would send and runs it
   * through the real webhook path.
   */
  async mockComplete(auth: AuthContext, intentId: string, outcome: "captured" | "failed", method?: string) {
    if (this.deps.payments.name !== "mock" || this.deps.config.nodeEnv === "production") throw new ApiError("not_found", "Route not found");
    const i = await this.getIntent(auth, intentId);
    const { body, signature } = (this.deps.payments as MockProvider).simulate({ orderRef: i.providerRef!, amountPaise: i.amountPaise, outcome, method });
    return this.webhook(null, body, signature);
  }

  async webhook(req: FastifyRequest | null, raw: Buffer, signature: string | undefined, eventIdHeader?: string) {
    const p = this.deps.payments;
    if (!p.verifySignature(raw, signature)) {
      if (req) await writeAudit(this.deps.db, metaOf(req, null), { action: "payment.webhook.bad_signature", entity: "WebhookEvent", after: snapshot({ provider: p.name, bytes: raw.length }) });
      throw new ApiError("unauthenticated", "Invalid signature");
    }
    let body: unknown;
    try {
      body = JSON.parse(raw.toString("utf8"));
    } catch {
      throw new ApiError("bad_request", "Invalid JSON");
    }
    const ev = p.parseWebhook(body, eventIdHeader);
    if (!ev.eventId) throw new ApiError("bad_request", "Missing event id");
    try {
      return await this.deps.db.$transaction(async (tx) => {
        const we = await tx.webhookEvent.create({ data: { provider: p.name, providerEventId: ev.eventId, eventType: ev.type, signatureValid: true, payload: body as Prisma.InputJsonValue } });
        const outcome = await this.applyWebhookTx(tx, ev);
        await tx.webhookEvent.update({ where: { id: we.id }, data: { processedAt: this.deps.now(), error: outcome.error ?? null } });
        await writeAudit(tx, req ? metaOf(req, null) : { actorUserId: null, actorRole: "gateway", ip: null, userAgent: null, requestId: `webhook-${ev.eventId}` }, { action: `payment.webhook.${ev.type}`, entity: "WebhookEvent", entityId: we.id, after: snapshot({ intentId: outcome.intentId ?? null, result: outcome.result }) });
        return { received: true, duplicate: false, result: outcome.result };
      });
    } catch (e) {
      // Replay: the same provider event id was already recorded. Nothing is applied twice.
      if ((e as { code?: string }).code === "P2002" && String((e as { meta?: { target?: unknown } }).meta?.target ?? "").includes("providerEventId")) return { received: true, duplicate: true, result: "duplicate" };
      throw e;
    }
  }

  private async applyWebhookTx(tx: Tx, ev: ReturnType<Deps["payments"]["parseWebhook"]>): Promise<{ result: string; intentId?: string; error?: string }> {
    if (ev.type === "refund.processed" || ev.type === "refund.failed") {
      // Found by our Refund id (notes.refund_id) or by the gateway's refund id.
      const or = [...(ev.refundId ? [{ id: ev.refundId }] : []), ...(ev.refundRef ? [{ providerRef: ev.refundRef }] : [])];
      const r = or.length ? await tx.refund.findFirst({ where: { OR: or }, select: { id: true } }) : null;
      if (!r) return { result: "unknown_refund", error: "no refund for this reference" };
      const meta = { actorUserId: null, actorRole: "gateway", ip: null, userAgent: null, requestId: `webhook-${ev.eventId}` };
      const result = await this.settleRefundTx(tx, meta, r.id, ev.type === "refund.processed" ? "succeeded" : "failed", ev.refundRef);
      return { result: `refund_${result}` };
    }
    if (ev.type !== "payment.captured" && ev.type !== "payment.failed") return { result: "ignored" };
    const intent = ev.orderRef ? await tx.paymentIntent.findUnique({ where: { providerRef: ev.orderRef } }) : null;
    if (!intent) return { result: "unknown_intent", error: "no intent for this order reference" };
    if (ev.type === "payment.failed") {
      // A failed attempt is not final: the payer may retry on the same gateway order, and a later
      // capture must still be recorded. The intent stays pending until it is paid or expires.
      if (intent.status === "succeeded") return { result: "already_paid", intentId: intent.id };
      await emitEvent(tx, "payment.failed", { type: "PaymentIntent", id: intent.id }, { intentId: intent.id, billId: intent.billId, reason: (ev.reason ?? "declined").slice(0, 200) });
      return { result: "attempt_failed", intentId: intent.id };
    }
    if (ev.amountPaise !== intent.amountPaise) return { result: "amount_mismatch", intentId: intent.id, error: `expected ${intent.amountPaise}, got ${ev.amountPaise}` };
    // The conditional transition is the double-pay guard: only one event can move the intent.
    const n = await tx.paymentIntent.updateMany({ where: { id: intent.id, status: { in: ["created", "pending", "expired", "failed", "cancelled"] } }, data: { status: "succeeded" } });
    if (n.count !== 1) return { result: "already_paid", intentId: intent.id };
    if (!intent.billId) return { result: "no_bill", intentId: intent.id, error: "intent has no bill" };
    // Money was taken at the gateway. If the bill no longer has that much due (paid at the counter
    // meanwhile), never throw (that would roll back and lose the capture): keep it as unapplied
    // and list it in the admin dead letters so it is refunded.
    await lockBill(tx, intent.billId);
    const b = await tx.bill.findUniqueOrThrow({ where: { id: intent.billId } });
    const due = Math.min(Math.max(0, b.totalPaise - b.discountPaise - (b.paidPaise - b.refundedPaise)), b.totalPaise - b.discountPaise - b.paidPaise);
    if (intent.amountPaise > due || b.status === "cancelled" || b.status === "refunded") {
      await tx.deadLetter.create({ data: { consumer: "payments.unapplied", eventId: ev.eventId, payload: { intentId: intent.id, billId: intent.billId, amountPaise: intent.amountPaise, duePaise: due, paymentRef: ev.paymentRef } as Prisma.InputJsonValue, error: "Captured payment exceeds what is due on the bill: refund it at the gateway", attempts: 1 } });
      return { result: "unapplied", intentId: intent.id, error: `captured ${intent.amountPaise} but only ${due} due; refund needed` };
    }
    await recordPaymentTx(tx, { billId: intent.billId, amountPaise: intent.amountPaise, method: METHOD(ev.method), intentId: intent.id });
    await this.afterBillPaidTx(tx, intent.billId);
    return { result: "paid", intentId: intent.id };
  }

  /** A store order that is now fully paid moves on: the lab can take the sample, the pharmacy can prepare. */
  private async afterBillPaidTx(tx: Tx, billId: string) {
    const b = await tx.bill.findUniqueOrThrow({ where: { id: billId }, select: { status: true, storeOrderId: true } });
    if (b.status !== "paid") return;
    // Nothing is due any more: other live online payments for this bill are cancelled.
    await tx.paymentIntent.updateMany({ where: { billId, status: { in: ["created", "pending"] } }, data: { status: "cancelled" } });
    if (!b.storeOrderId) return;
    // "expired": a late webhook for an order whose payment window had closed still completes it.
    await tx.storeOrder.updateMany({ where: { id: b.storeOrderId, status: { in: ["created", "awaiting_payment", "expired"] } }, data: { status: "confirmed" } });
    await tx.labOrder.updateMany({ where: { storeOrderId: b.storeOrderId, status: "awaiting_payment" }, data: { status: "scheduled" } });
    await tx.pharmacyOrder.updateMany({ where: { storeOrderId: b.storeOrderId, status: "awaiting_payment" }, data: { status: "paid" } });
  }

  async expireStale(): Promise<number> {
    return expireStaleIntents(this.deps.db, this.deps.now());
  }

  // ------------------------------------------------------------ refunds

  async refund(req: FastifyRequest, auth: AuthContext, paymentId: string, body: { amountPaise: number; reason: string }) {
    const p = await this.deps.db.payment.findUnique({ where: { id: paymentId }, include: { refunds: true, intent: true, bill: true } });
    if (!p) throw new ApiError("not_found", "Payment not found");
    if (p.status === "failed") throw new ApiError("conflict", "A failed payment cannot be refunded");
    const already = p.refunds.filter((r) => r.status !== "failed").reduce((a, r) => a + r.amountPaise, 0);
    const why = refundRefusal(p.amountPaise, already, body.amountPaise);
    if (why) throw new ApiError("validation_failed", `Refund refused: ${why}`);
    let paymentRef: string | null = null;
    if (p.intent) {
      const captured = await this.deps.db.webhookEvent.findFirst({ where: { provider: p.intent.provider, eventType: "payment.captured", payload: { path: ["payload", "payment", "entity", "order_id"], equals: p.intent.providerRef ?? "" } }, orderBy: { receivedAt: "desc" } });
      paymentRef = (captured?.payload as { payload?: { payment?: { entity?: { id?: string } } } } | null)?.payload?.payment?.entity?.id ?? null;
      if (!paymentRef) throw new ApiError("conflict", "The gateway payment reference is missing; refund at the counter");
    }
    // 1. Record the refund as pending under the bill lock BEFORE any money moves. The re-check
    //    counts pending refunds too, so two refunds at once can never exceed the payment.
    const pending = await this.deps.db.$transaction(async (tx) => {
      await lockBill(tx, p.billId);
      const sum = await tx.refund.aggregate({ where: { paymentId, status: { not: "failed" } }, _sum: { amountPaise: true } });
      const again = refundRefusal(p.amountPaise, sum._sum.amountPaise ?? 0, body.amountPaise);
      if (again) throw new ApiError("validation_failed", `Refund refused: ${again}`);
      const r = await tx.refund.create({ data: { paymentId, amountPaise: body.amountPaise, reason: body.reason, status: "pending", createdById: auth.userId } });
      await writeAudit(tx, metaOf(req), { action: "refund.create", entity: "Refund", entityId: r.id, after: snapshot({ paymentId, billId: p.billId, amountPaise: body.amountPaise, reason: body.reason, online: Boolean(paymentRef) }) });
      return r;
    });
    // 2. Online: ask the gateway, with our Refund id as the idempotency key. Counter: the cash is handed back now.
    let outcome: { status: "succeeded" | "pending" | "failed"; providerRef: string | null } = { status: "succeeded", providerRef: null };
    if (paymentRef) {
      try {
        const g = await this.deps.payments.refund({ paymentRef, amountPaise: body.amountPaise, refundId: pending.id });
        outcome = { status: g.status, providerRef: g.refundRef };
      } catch (e) {
        // Declined: nothing moved. Anything else (timeout, 5xx) is ambiguous: the refund stays
        // pending (still counted against the payment) until the gateway's refund webhook settles it.
        outcome = { status: e instanceof RefundDeclinedError ? "failed" : "pending", providerRef: null };
        req.log.warn({ refundId: pending.id, err: (e as Error).message }, "gateway refund call did not succeed");
      }
    }
    // 3. Settle: only a succeeded refund changes the ledger, reverses orders and tells the patient.
    await this.deps.db.$transaction((tx) => this.settleRefundTx(tx, metaOf(req), pending.id, outcome.status, outcome.providerRef));
    const r = await this.deps.db.refund.findUniqueOrThrow({ where: { id: pending.id } });
    if (r.status === "failed") throw new ApiError("conflict", "The payment gateway declined the refund; nothing was refunded");
    return { id: r.id, amountPaise: r.amountPaise, status: r.status, bill: billOut(await this.loadBill(p.billId)) };
  }

  /**
   * Moves a pending refund to its outcome, once (a conditional update; the API response and the
   * gateway webhook may both report it). "pending" only records the gateway's refund id.
   */
  private async settleRefundTx(tx: Tx, meta: ReturnType<typeof metaOf>, refundId: string, status: "succeeded" | "pending" | "failed", providerRef: string | null): Promise<string> {
    const r0 = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, select: { payment: { select: { billId: true } } } });
    await lockBill(tx, r0.payment.billId);
    if (status === "pending") {
      if (providerRef) await tx.refund.updateMany({ where: { id: refundId, providerRef: null }, data: { providerRef } });
      return "pending";
    }
    const n = await tx.refund.updateMany({ where: { id: refundId, status: "pending" }, data: { status, ...(providerRef ? { providerRef } : {}) } });
    if (n.count !== 1) return "already_settled";
    const r = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: { include: { bill: { select: { patientId: true } } } } } });
    const billId = r.payment.billId;
    if (status === "succeeded") {
      const sum = await tx.refund.aggregate({ where: { paymentId: r.paymentId, status: "succeeded" }, _sum: { amountPaise: true } });
      await tx.payment.update({ where: { id: r.paymentId }, data: { status: paymentStatusAfterRefund(r.payment.amountPaise, sum._sum.amountPaise ?? 0) } });
      const bill = await recalcBillTx(tx, billId);
      if (bill.status === "refunded") await this.reverseOrdersTx(tx, r.createdById, billId);
      await emitEvent(tx, "payment.refunded", { type: "Refund", id: r.id }, { refundId: r.id, paymentId: r.paymentId, billId, patientId: r.payment.bill.patientId, amountPaise: r.amountPaise });
    }
    await writeAudit(tx, meta, { action: `refund.${status}`, entity: "Refund", entityId: r.id, after: snapshot({ paymentId: r.paymentId, billId, amountPaise: r.amountPaise, providerRef: r.providerRef }) });
    return status;
  }

  /**
   * A fully refunded bill reverses its orders: store orders are cancelled, lab orders without a
   * sample are cancelled, uncollected pharmacy orders are cancelled, and collected medicines go
   * back to their batches (return movements).
   */
  private async reverseOrdersTx(tx: Tx, actorUserId: string, billId: string) {
    const lines = await tx.billLine.findMany({ where: { billId, refType: { in: ["PharmacyOrderItem", "LabOrderItem"] } }, select: { refType: true, refId: true } });
    const bill = await tx.bill.findUniqueOrThrow({ where: { id: billId }, select: { storeOrderId: true } });
    const pharmItems = await tx.pharmacyOrderItem.findMany({ where: { id: { in: lines.filter((l) => l.refType === "PharmacyOrderItem").map((l) => l.refId!) } }, select: { orderId: true } });
    const labItems = await tx.labOrderItem.findMany({ where: { id: { in: lines.filter((l) => l.refType === "LabOrderItem").map((l) => l.refId!) } }, select: { labOrderId: true } });
    const pharmOrders = new Set(pharmItems.map((i) => i.orderId));
    const labOrders = new Set(labItems.map((i) => i.labOrderId));
    if (bill.storeOrderId) {
      for (const o of await tx.pharmacyOrder.findMany({ where: { storeOrderId: bill.storeOrderId }, select: { id: true } })) pharmOrders.add(o.id);
      for (const o of await tx.labOrder.findMany({ where: { storeOrderId: bill.storeOrderId }, select: { id: true } })) labOrders.add(o.id);
      await tx.storeOrder.update({ where: { id: bill.storeOrderId }, data: { status: "cancelled" } });
    }
    await tx.labOrder.updateMany({ where: { id: { in: [...labOrders] }, status: { in: ["created", "awaiting_payment", "scheduled"] } }, data: { status: "cancelled" } });
    for (const id of pharmOrders) {
      const o = await tx.pharmacyOrder.findUniqueOrThrow({ where: { id } });
      if (o.status === "collected") {
        const sales = await tx.stockMovement.findMany({ where: { refType: "PharmacyOrder", refId: id, type: "sale" } });
        for (const s of sales) {
          await tx.stockBatch.update({ where: { id: s.batchId! }, data: { qty: { increment: -s.qtyDelta } } });
          await tx.stockMovement.create({ data: { medicineId: s.medicineId, batchId: s.batchId, type: "return", qtyDelta: -s.qtyDelta, refType: "Refund", refId: id, reason: "refund: medicines returned", actorUserId } });
        }
      } else if (!["cancelled", "expired"].includes(o.status)) {
        await tx.pharmacyOrder.update({ where: { id }, data: { status: "cancelled" } });
      }
    }
  }

  // ------------------------------------------------------------ receipts

  async receiptPdf(req: FastifyRequest, auth: AuthContext, receiptNo: number) {
    const r = await this.deps.db.receipt.findUnique({ where: { receiptNo }, include: { bill: { include: { patient: { select: { uhid: true, name: true } }, lines: true } }, payment: true } });
    if (!r) throw new ApiError("not_found", "Receipt not found");
    await this.assertBillAccess(auth, r.bill.patientId).catch(() => {
      throw new ApiError("not_found", "Receipt not found");
    });
    await writeAudit(this.deps.db, metaOf(req), { action: "receipt.download", entity: "Receipt", entityId: r.id });
    const ist = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(r.issuedAt);
    const lines = [
      `Receipt No: ${r.receiptNo}`,
      `Date: ${ist}`,
      `Bill No: ${r.bill.billNo}`,
      `Patient: ${r.bill.patient.name} (UHID ${r.bill.patient.uhid})`,
      "",
      ...r.bill.lines.map((l) => `${l.description.slice(0, 60)}  x${l.qty}  ${rupees(l.amountPaise)}`),
      "",
      `Bill total: ${rupees(r.bill.totalPaise)}`,
      `This payment: ${r.payment ? `${rupees(r.payment.amountPaise)} (${r.payment.method})` : "-"}`,
      `Paid so far: ${rupees(r.bill.paidPaise)}   Refunded: ${rupees(r.bill.refundedPaise)}`,
      "",
      r.mock || r.bill.mock ? "DEMO DATA - not a real receipt" : "Thank you. Narayana Hospital, Nellore.",
    ];
    return textPdf("Narayana Hospital - Payment receipt", lines);
  }

  // ------------------------------------------------------------ claims

  async createClaim(req: FastifyRequest, body: { billId: string; schemeId?: string | null; insurerId?: string | null; amountClaimedPaise: number; notes?: string | null }) {
    if (Boolean(body.schemeId) === Boolean(body.insurerId)) throw new ApiError("validation_failed", "Give exactly one of schemeId or insurerId");
    const b = await this.loadBill(body.billId);
    if (body.amountClaimedPaise > b.totalPaise - b.discountPaise) throw new ApiError("validation_failed", "The claim is larger than the bill");
    const c = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.schemeClaim.create({ data: { billId: b.id, patientId: b.patientId, schemeId: body.schemeId ?? null, insurerId: body.insurerId ?? null, amountClaimedPaise: body.amountClaimedPaise, notes: body.notes ?? null } });
      await writeAudit(tx, metaOf(req), { action: "claim.create", entity: "SchemeClaim", entityId: row.id, after: snapshot({ billId: b.id, amountClaimedPaise: body.amountClaimedPaise }) });
      return row;
    });
    return claimOut(c);
  }

  async updateClaim(req: FastifyRequest, id: string, body: { status: "draft" | "submitted" | "query" | "approved" | "rejected" | "settled"; claimNo?: string | null; amountApprovedPaise?: number | null; notes?: string | null }) {
    const before = await this.deps.db.schemeClaim.findUnique({ where: { id } });
    if (!before) throw new ApiError("not_found", "Claim not found");
    const NEXT: Record<string, string[]> = { draft: ["submitted"], submitted: ["query", "approved", "rejected"], query: ["submitted", "rejected"], approved: ["settled"], rejected: [], settled: [] };
    if (body.status !== before.status && !NEXT[before.status]!.includes(body.status)) throw new ApiError("conflict", `A ${before.status} claim cannot become ${body.status}`);
    if ((body.status === "approved" || body.status === "settled") && (body.amountApprovedPaise ?? before.amountApprovedPaise) === null) throw new ApiError("validation_failed", "amountApprovedPaise is required");
    const c = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.schemeClaim.update({
        where: { id },
        data: {
          status: body.status,
          ...(body.claimNo !== undefined ? { claimNo: body.claimNo } : {}),
          ...(body.amountApprovedPaise !== undefined ? { amountApprovedPaise: body.amountApprovedPaise } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          ...(body.status === "submitted" && !before.submittedAt ? { submittedAt: this.deps.now() } : {}),
          ...(body.status === "settled" ? { settledAt: this.deps.now() } : {}),
        },
      });
      await writeAudit(tx, metaOf(req), { action: "claim.update", entity: "SchemeClaim", entityId: id, before: snapshot({ status: before.status }), after: snapshot({ status: row.status, amountApprovedPaise: row.amountApprovedPaise }) });
      return row;
    });
    return claimOut(c);
  }

  async listClaims(q: { cursor?: string; limit: number }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.deps.db.schemeClaim.findMany({ where: afterCursor(c), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows, q.limit);
    return { items: page.rows.map(claimOut), nextCursor: page.nextCursor };
  }

  // ------------------------------------------------------------ cash close and export

  /** Expected = cash taken at this counter on that IST day, minus cash refunds made from it. */
  async cashClose(req: FastifyRequest, auth: AuthContext, body: { date: string; counter: string; countedPaise: number; notes?: string | null }) {
    const from = istDayStartUtc(body.date);
    const to = istDayStartUtc(addDays(body.date, 1));
    const [taken, refunded] = await Promise.all([
      this.deps.db.payment.aggregate({ where: { method: "cash", counter: body.counter, createdAt: { gte: from, lt: to }, status: { not: "failed" } }, _sum: { amountPaise: true } }),
      this.deps.db.refund.aggregate({ where: { payment: { method: "cash", counter: body.counter }, createdAt: { gte: from, lt: to }, status: "succeeded" }, _sum: { amountPaise: true } }),
    ]);
    const expected = (taken._sum.amountPaise ?? 0) - (refunded._sum.amountPaise ?? 0);
    try {
      const row = await this.deps.db.$transaction(async (tx) => {
        const r = await tx.dailyCashClose.create({ data: { date: new Date(`${body.date}T00:00:00Z`), counter: body.counter, closedById: auth.userId, expectedPaise: expected, countedPaise: body.countedPaise, variancePaise: body.countedPaise - expected, notes: body.notes ?? null } });
        await writeAudit(tx, metaOf(req), { action: "cashclose.perform", entity: "DailyCashClose", entityId: r.id, after: snapshot({ date: body.date, counter: body.counter, expectedPaise: expected, countedPaise: body.countedPaise }) });
        return r;
      });
      return { id: row.id, date: body.date, counter: row.counter, expectedPaise: row.expectedPaise, countedPaise: row.countedPaise, variancePaise: row.variancePaise };
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ApiError("conflict", "This counter is already closed for that day");
      throw e;
    }
  }

  /** Payments and refunds in a date range as CSV (cells starting with = + - @ are neutralised). */
  async exportCsv(req: FastifyRequest, q: { from: string; to: string }) {
    if (q.to < q.from) throw new ApiError("validation_failed", "`to` is before `from`");
    const from = istDayStartUtc(q.from);
    const to = istDayStartUtc(addDays(q.to, 1));
    if (to.getTime() - from.getTime() > 92 * 86_400_000) throw new ApiError("validation_failed", "At most 92 days per export");
    const pays = await this.deps.db.payment.findMany({ where: { createdAt: { gte: from, lt: to } }, include: { bill: { select: { billNo: true } }, receipt: { select: { receiptNo: true } }, refunds: true }, orderBy: { createdAt: "asc" } });
    const cell = (v: unknown) => {
      let s = String(v ?? "");
      // Formula injection: neutralise text a spreadsheet would run; plain numbers stay numbers.
      if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [["type", "date_ist", "bill_no", "receipt_no", "method", "counter", "amount_paise", "status"].join(",")];
    const ist = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().replace("T", " ").slice(0, 19);
    for (const p of pays) {
      rows.push(["payment", ist(p.createdAt), p.bill.billNo, p.receipt?.receiptNo ?? "", p.method, p.counter ?? "", p.amountPaise, p.status].map(cell).join(","));
      for (const r of p.refunds) rows.push(["refund", ist(r.createdAt), p.bill.billNo, "", p.method, p.counter ?? "", -r.amountPaise, r.status].map(cell).join(","));
    }
    await writeAudit(this.deps.db, metaOf(req), { action: "billing.export", entity: "Payment", after: snapshot({ from: q.from, to: q.to, rows: rows.length - 1 }) });
    return `${rows.join("\n")}\n`;
  }

  async assertCanPay(req: FastifyRequest, auth: AuthContext) {
    if (!auth.permissions.has("payment.record") && !auth.roles.includes("patient")) throw await denied(this.deps, req, "missing payment.record", "PaymentIntent");
  }
}

function claimOut(c: Prisma.SchemeClaimGetPayload<object>) {
  return { id: c.id, billId: c.billId, patientId: c.patientId, schemeId: c.schemeId, insurerId: c.insurerId, claimNo: c.claimNo, amountClaimedPaise: c.amountClaimedPaise, amountApprovedPaise: c.amountApprovedPaise, status: c.status, notes: c.notes, submittedAt: c.submittedAt?.toISOString() ?? null, settledAt: c.settledAt?.toISOString() ?? null };
}

/**
 * Reconciliation job: intents past their expiry are expired, and so are the unpaid online
 * store orders they belonged to. A late webhook for an expired intent still pays it (the money
 * was taken), see applyWebhookTx.
 */
export async function expireStaleIntents(db: Deps["db"], now: Date): Promise<number> {
  const stale = await db.paymentIntent.findMany({ where: { status: { in: ["created", "pending"] }, expiresAt: { lt: now } }, select: { id: true, storeOrderId: true } });
  for (const i of stale) {
    await db.$transaction(async (tx) => {
      const n = await tx.paymentIntent.updateMany({ where: { id: i.id, status: { in: ["created", "pending"] } }, data: { status: "expired" } });
      if (n.count === 1 && i.storeOrderId) await tx.storeOrder.updateMany({ where: { id: i.storeOrderId, status: "awaiting_payment" }, data: { status: "expired" } });
    });
  }
  return stale.length;
}

/** A store order whose prescription is not verified yet (or was rejected) cannot be paid online. */
export async function assertPayableNow(db: Deps["db"] | Tx, storeOrderId: string | null): Promise<void> {
  if (!storeOrderId) return;
  const blocked = await db.pharmacyOrder.count({ where: { storeOrderId, status: { in: ["rx_pending", "rx_rejected", "cancelled"] } } });
  if (blocked) throw new ApiError("conflict", "The prescription has to be verified by the pharmacist before this order can be paid");
}
