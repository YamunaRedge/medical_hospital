/**
 * The billing ledger, shared by every module that charges or takes money (check-in, visit
 * completion, stores, pharmacy, counter, webhooks). Everything here runs inside the CALLER's
 * transaction, so the domain change, its bill lines, the bill totals, the audit row and the
 * outbox event commit together or not at all.
 *
 * Bill totals are never edited directly: they are recomputed from the lines, payments and
 * refunds (domain/billing.ts) after every change, under a row lock on the bill.
 */
import { randomInt } from "node:crypto";
import type { Prisma } from "@nmh/db";
import { emitEvent } from "../audit.ts";
import type { Deps } from "../deps.ts";
import { billTotals } from "../domain/billing.ts";
import { istDateOf } from "../domain/slots.ts";
import { ApiError } from "../errors.ts";

type Tx = Prisma.TransactionClient;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Human-friendly document number: <prefix>-<yyyymmdd IST>-<6 random>, e.g. B-20261104-7KQ2MZ. */
export const docNo = (prefix: string, now: Date) => `${prefix}-${istDateOf(now).replaceAll("-", "")}-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;
export const refCode = (prefix: string, len = 7) => `${prefix}${Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;

export interface NewLine {
  type: "consultation" | "test" | "medicine" | "package" | "other";
  description: string;
  refType?: string | null;
  refId?: string | null;
  qty: number;
  unitPricePaise: number;
  /** GST per unit. The stored line holds the line total (DB CHECK: amount = qty x unit + gst). */
  gstPaise: number;
}

export async function openBillTx(tx: Tx, deps: Deps, args: { patientId: string; visitId?: string | null; storeOrderId?: string | null; source: string }): Promise<string> {
  const b = await tx.bill.create({ data: { billNo: docNo("B", deps.now()), patientId: args.patientId, visitId: args.visitId ?? null, storeOrderId: args.storeOrderId ?? null }, select: { id: true } });
  await emitEvent(tx, "bill.created", { type: "Bill", id: b.id }, { billId: b.id, patientId: args.patientId, source: args.source });
  return b.id;
}

/** The visit's open bill, or a new one. */
export async function billForVisitTx(tx: Tx, deps: Deps, visit: { id: string; patientId: string }): Promise<string> {
  const existing = await tx.bill.findFirst({ where: { visitId: visit.id, status: { in: ["open", "partially_paid"] } }, orderBy: { createdAt: "asc" }, select: { id: true } });
  return existing?.id ?? openBillTx(tx, deps, { patientId: visit.patientId, visitId: visit.id, source: "visit" });
}

export async function addLinesTx(tx: Tx, billId: string, lines: NewLine[]): Promise<void> {
  if (!lines.length) return;
  await lockBill(tx, billId);
  const bill = await tx.bill.findUniqueOrThrow({ where: { id: billId }, select: { status: true } });
  if (bill.status === "cancelled" || bill.status === "refunded") throw new ApiError("conflict", `A ${bill.status} bill cannot take new lines`);
  await tx.billLine.createMany({
    data: lines.map((l) => ({ billId, type: l.type, description: l.description.slice(0, 200), refType: l.refType ?? null, refId: l.refId ?? null, qty: l.qty, unitPricePaise: l.unitPricePaise, gstPaise: l.qty * l.gstPaise, amountPaise: l.qty * (l.unitPricePaise + l.gstPaise) })),
  });
  await recalcBillTx(tx, billId);
}

export async function lockBill(tx: Tx, billId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Bill" WHERE id = ${billId} FOR UPDATE`;
}

/** Recomputes total, paid, refunded and status from the rows. Call with the bill locked. */
export async function recalcBillTx(tx: Tx, billId: string) {
  const [bill, lines, payments, refunds] = await Promise.all([
    tx.bill.findUniqueOrThrow({ where: { id: billId } }),
    tx.billLine.findMany({ where: { billId }, select: { amountPaise: true } }),
    tx.payment.aggregate({ where: { billId, status: { not: "failed" } }, _sum: { amountPaise: true } }),
    tx.refund.aggregate({ where: { payment: { billId }, status: "succeeded" }, _sum: { amountPaise: true } }),
  ]);
  const paid = payments._sum.amountPaise ?? 0;
  const refunded = refunds._sum.amountPaise ?? 0;
  const t = billTotals(lines.map((l) => ({ qty: 1, unitPricePaise: l.amountPaise, gstPaise: 0 })), bill.discountPaise, paid, refunded);
  const status = bill.status === "cancelled" ? "cancelled" : t.status;
  return tx.bill.update({
    where: { id: billId },
    data: { totalPaise: t.totalPaise, paidPaise: paid, refundedPaise: refunded, status, closedAt: status === "paid" || status === "refunded" ? (bill.closedAt ?? new Date()) : null },
  });
}

/**
 * Records a successful payment on a bill: Payment + numbered Receipt + bill recompute + event.
 * Receipt numbers come from a sequence inside this transaction (a rolled-back payment can leave
 * a gap, never a duplicate).
 */
export async function recordPaymentTx(
  tx: Tx,
  args: { billId: string; amountPaise: number; method: "upi" | "card" | "netbanking" | "cash" | "counter" | "scheme"; intentId?: string | null; receivedById?: string | null; counter?: string | null },
): Promise<{ paymentId: string; receiptNo: number; receiptId: string }> {
  await lockBill(tx, args.billId);
  const bill = await tx.bill.findUniqueOrThrow({ where: { id: args.billId } });
  if (bill.status === "cancelled" || bill.status === "refunded") throw new ApiError("conflict", `A ${bill.status} bill cannot take payments`);
  // Gross payments may never exceed what is payable (DB CHECK); a refunded bill is not re-paid.
  const due = Math.min(Math.max(0, bill.totalPaise - bill.discountPaise - (bill.paidPaise - bill.refundedPaise)), bill.totalPaise - bill.discountPaise - bill.paidPaise);
  if (args.amountPaise > due) throw new ApiError("validation_failed", `Only ${due} paise is due on this bill`, { duePaise: due });
  const p = await tx.payment.create({ data: { billId: args.billId, intentId: args.intentId ?? null, method: args.method, amountPaise: args.amountPaise, status: "succeeded", receivedById: args.receivedById ?? null, counter: args.counter ?? null } });
  const r = await tx.receipt.create({ data: { billId: args.billId, paymentId: p.id }, select: { id: true, receiptNo: true } });
  await recalcBillTx(tx, args.billId);
  await emitEvent(tx, "payment.succeeded", { type: "Payment", id: p.id }, { paymentId: p.id, billId: args.billId, patientId: bill.patientId, amountPaise: args.amountPaise, method: args.method, receiptNo: r.receiptNo });
  return { paymentId: p.id, receiptNo: r.receiptNo, receiptId: r.id };
}

export function billOut(b: Prisma.BillGetPayload<{ include: { lines: true; payments: { include: { refunds: true; receipt: true } } } }>) {
  return {
    id: b.id,
    billNo: b.billNo,
    patientId: b.patientId,
    visitId: b.visitId,
    storeOrderId: b.storeOrderId,
    status: b.status,
    totalPaise: b.totalPaise,
    discountPaise: b.discountPaise,
    paidPaise: b.paidPaise,
    refundedPaise: b.refundedPaise,
    duePaise: Math.max(0, b.totalPaise - b.discountPaise - (b.paidPaise - b.refundedPaise)),
    createdAt: b.createdAt.toISOString(),
    lines: b.lines.map((l) => ({ id: l.id, type: l.type, description: l.description, refType: l.refType, refId: l.refId, qty: l.qty, unitPricePaise: l.unitPricePaise, gstPaise: l.gstPaise, amountPaise: l.amountPaise })),
    payments: b.payments.map((p) => ({
      id: p.id,
      method: p.method,
      amountPaise: p.amountPaise,
      status: p.status,
      createdAt: p.createdAt.toISOString(),
      receiptNo: p.receipt?.receiptNo ?? null,
      refunds: p.refunds.map((r) => ({ id: r.id, amountPaise: r.amountPaise, status: r.status, reason: r.reason, createdAt: r.createdAt.toISOString() })),
    })),
  };
}

export const billInclude = { lines: { orderBy: { createdAt: "asc" } }, payments: { include: { refunds: true, receipt: true }, orderBy: { createdAt: "asc" } } } satisfies Prisma.BillInclude;
