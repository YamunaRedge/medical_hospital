/** Pharmacy stock rules (pure). The database CHECK keeps StockBatch.qty >= 0 as a last line. */

export interface BatchView {
  id: string;
  batchNo: string;
  expiryDate: Date;
  qty: number;
}

export interface Allocation {
  batchId: string;
  qty: number;
}

/**
 * First-expiry-first-out: take from the batch that expires first. Expired batches (expiry
 * before `asOf`) are never sold. Returns null when there is not enough sellable stock, so a
 * sale can never drive stock negative.
 */
export function allocateFefo(batches: BatchView[], wanted: number, asOf: Date): Allocation[] | null {
  if (!Number.isInteger(wanted) || wanted <= 0) return null;
  const sellable = batches.filter((b) => b.qty > 0 && b.expiryDate >= asOf).sort((a, b) => a.expiryDate.getTime() - b.expiryDate.getTime() || a.batchNo.localeCompare(b.batchNo));
  const out: Allocation[] = [];
  let left = wanted;
  for (const b of sellable) {
    if (left === 0) break;
    const take = Math.min(b.qty, left);
    out.push({ batchId: b.id, qty: take });
    left -= take;
  }
  return left === 0 ? out : null;
}

export const isLowStock = (onHand: number, reorderLevel: number): boolean => onHand <= reorderLevel;

/** A batch is near expiry when it expires within `days` of `asOf` and still has stock. */
export const isNearExpiry = (b: { expiryDate: Date; qty: number }, asOf: Date, days = 60): boolean =>
  b.qty > 0 && b.expiryDate >= asOf && b.expiryDate.getTime() - asOf.getTime() <= days * 86_400_000;

const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** 6-character pick-up code (no 0/O/1/I). */
export function pickupCode(rand: (n: number) => number): string {
  return Array.from({ length: 6 }, () => CODE[rand(CODE.length)]).join("");
}
