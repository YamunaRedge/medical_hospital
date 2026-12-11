/** Billing rules (pure, integer paise only). */

export interface LineInput {
  qty: number;
  unitPricePaise: number;
  gstPaise: number; // GST per unit, already computed
}

export const lineAmount = (l: LineInput): number => l.qty * (l.unitPricePaise + l.gstPaise);

/** GST per unit from a rate in basis points (1200 = 12%), rounded half up to the paisa. */
export const gstPerUnit = (unitPricePaise: number, rateBp: number): number => Math.round((unitPricePaise * rateBp) / 10_000);

/**
 * Medicines: the printed MRP already includes GST (Legal Metrology rules). Split it into the
 * taxable value and the GST per unit so that taxable + gst === MRP exactly.
 */
export function splitMrp(mrpPaise: number, rateBp: number): { unitPricePaise: number; gstPaise: number } {
  const taxable = Math.round((mrpPaise * 10_000) / (10_000 + rateBp));
  return { unitPricePaise: taxable, gstPaise: mrpPaise - taxable };
}

export interface BillTotals {
  totalPaise: number;
  duePaise: number;
  status: "open" | "partially_paid" | "paid" | "refunded";
}

/** Status from what was charged, discounted, paid and refunded. */
export function billTotals(lines: LineInput[], discountPaise: number, paidPaise: number, refundedPaise: number): BillTotals {
  const total = lines.reduce((a, l) => a + lineAmount(l), 0);
  const payable = Math.max(0, total - discountPaise);
  const netPaid = paidPaise - refundedPaise;
  const due = Math.max(0, payable - netPaid);
  const status = paidPaise > 0 && refundedPaise >= paidPaise ? "refunded" : payable > 0 && netPaid >= payable ? "paid" : netPaid > 0 ? "partially_paid" : payable === 0 && lines.length > 0 ? "paid" : "open";
  return { totalPaise: total, duePaise: due, status };
}

/** A refund may not exceed what is left of the payment; returns the reason it is refused, or null. */
export function refundRefusal(paymentPaise: number, alreadyRefundedPaise: number, requestPaise: number): string | null {
  if (!Number.isInteger(requestPaise) || requestPaise <= 0) return "the amount must be a positive number of paise";
  if (alreadyRefundedPaise + requestPaise > paymentPaise) return `at most ${paymentPaise - alreadyRefundedPaise} paise can still be refunded`;
  return null;
}

export const paymentStatusAfterRefund = (paymentPaise: number, refundedPaise: number): "succeeded" | "partially_refunded" | "refunded" =>
  refundedPaise <= 0 ? "succeeded" : refundedPaise >= paymentPaise ? "refunded" : "partially_refunded";
