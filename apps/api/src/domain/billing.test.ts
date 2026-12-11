import { describe, expect, it } from "vitest";
import { billTotals, gstPerUnit, lineAmount, paymentStatusAfterRefund, refundRefusal, splitMrp } from "./billing.ts";
import { allocateFefo, isLowStock, isNearExpiry, pickupCode } from "./stock.ts";

describe("bill totals", () => {
  const lines = [
    { qty: 1, unitPricePaise: 50_000, gstPaise: 0 }, // consultation 500.00
    { qty: 2, unitPricePaise: 3_000, gstPaise: gstPerUnit(3_000, 1200) }, // 2 x (30.00 + 12% GST)
  ];
  it("sums lines with GST in integer paise", () => {
    expect(gstPerUnit(3_000, 1200)).toBe(360);
    expect(gstPerUnit(3_333, 500)).toBe(167); // 166.65 -> 167 (half up)
    expect(lineAmount(lines[1]!)).toBe(6_720);
    expect(billTotals(lines, 0, 0, 0)).toEqual({ totalPaise: 56_720, duePaise: 56_720, status: "open" });
  });
  it("status follows payments, discounts and refunds", () => {
    expect(billTotals(lines, 0, 20_000, 0)).toMatchObject({ duePaise: 36_720, status: "partially_paid" });
    expect(billTotals(lines, 6_720, 50_000, 0)).toMatchObject({ duePaise: 0, status: "paid" });
    expect(billTotals(lines, 0, 56_720, 56_720)).toMatchObject({ status: "refunded", duePaise: 56_720 });
    expect(billTotals(lines, 0, 56_720, 10_000)).toMatchObject({ status: "partially_paid", duePaise: 10_000 });
    expect(billTotals([], 0, 0, 0).status).toBe("open");
  });
});

describe("medicine MRP is GST-inclusive", () => {
  it("splits MRP into taxable value + GST that add up to exactly the MRP", () => {
    expect(splitMrp(3_000, 1200)).toEqual({ unitPricePaise: 2_679, gstPaise: 321 });
    for (const [mrp, bp] of [[1, 1200], [99_999, 1800], [4_500, 500], [12_345, 0]] as const) {
      const s = splitMrp(mrp, bp);
      expect(s.unitPricePaise + s.gstPaise).toBe(mrp);
    }
  });
});

describe("refund rules", () => {
  it("never more than what is left; status follows", () => {
    expect(refundRefusal(10_000, 0, 10_000)).toBeNull();
    expect(refundRefusal(10_000, 4_000, 7_000)).toMatch(/at most 6000/);
    expect(refundRefusal(10_000, 0, 0)).toMatch(/positive/);
    expect(refundRefusal(10_000, 0, 1.5)).toMatch(/positive/);
    expect(paymentStatusAfterRefund(10_000, 4_000)).toBe("partially_refunded");
    expect(paymentStatusAfterRefund(10_000, 10_000)).toBe("refunded");
  });
});

describe("stock (FEFO)", () => {
  const asOf = new Date("2026-12-01");
  const b = (id: string, expiry: string, qty: number) => ({ id, batchNo: id, expiryDate: new Date(expiry), qty });
  it("takes the earliest expiry first, across batches", () => {
    expect(allocateFefo([b("late", "2027-06-01", 10), b("soon", "2027-01-01", 3)], 5, asOf)).toEqual([{ batchId: "soon", qty: 3 }, { batchId: "late", qty: 2 }]);
  });
  it("never sells expired stock and refuses when there is not enough (never negative)", () => {
    expect(allocateFefo([b("old", "2026-11-01", 50), b("ok", "2027-01-01", 2)], 3, asOf)).toBeNull();
    expect(allocateFefo([b("ok", "2027-01-01", 2)], 2, asOf)).toEqual([{ batchId: "ok", qty: 2 }]);
    expect(allocateFefo([b("ok", "2027-01-01", 2)], 0, asOf)).toBeNull();
  });
  it("low stock and near expiry", () => {
    expect(isLowStock(10, 10)).toBe(true);
    expect(isLowStock(11, 10)).toBe(false);
    expect(isNearExpiry(b("x", "2027-01-15", 5), asOf)).toBe(true);
    expect(isNearExpiry(b("x", "2027-06-01", 5), asOf)).toBe(false);
    expect(isNearExpiry(b("x", "2027-01-15", 0), asOf)).toBe(false);
  });
  it("pick-up codes are 6 unambiguous characters", () => {
    let i = 0;
    const code = pickupCode((n) => i++ % n);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
});
