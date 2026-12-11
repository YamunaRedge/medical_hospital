import { describe, expect, it } from "vitest";
import { ErrorResponse, HTTP_STATUS_FOR, ErrorCode } from "./errors.ts";
import { IndianMobile, LocalizedText, PageQuery, Paise, Uhid } from "./primitives.ts";

describe("Paise", () => {
  it("accepts integer paise", () => expect(Paise.parse(49900)).toBe(49900));
  it("rejects fractional rupees", () => expect(Paise.safeParse(499.5).success).toBe(false));
  it("rejects negatives", () => expect(Paise.safeParse(-1).success).toBe(false));
  it("stops at the Int32 column bound", () => {
    expect(Paise.parse(2_147_483_647)).toBe(2_147_483_647);
    expect(Paise.safeParse(2_147_483_648).success).toBe(false);
  });
});

describe("LocalizedText", () => {
  it("requires both te and en", () => {
    expect(LocalizedText.safeParse({ te: "హృదయ వైద్యం", en: "Cardiology" }).success).toBe(true);
    expect(LocalizedText.safeParse({ te: "హృదయ వైద్యం" }).success).toBe(false);
    expect(LocalizedText.safeParse({ te: "  ", en: "Cardiology" }).success).toBe(false);
  });
});

describe("IndianMobile", () => {
  it.each([
    ["9876543210", "9876543210"],
    ["+91 98765 43210", "9876543210"],
    ["09876543210", "9876543210"],
    ["919876543210", "9876543210"],
  ])("normalises %s", (input, out) => expect(IndianMobile.parse(input)).toBe(out));
  it.each(["12345", "5876543210", "98765432101"])("rejects %s", (v) => expect(IndianMobile.safeParse(v).success).toBe(false));
});

describe("Uhid", () => {
  it("matches the NMH format", () => {
    expect(Uhid.safeParse("NMH-2026-000123").success).toBe(true);
    expect(Uhid.safeParse("NMH-26-1").success).toBe(false);
  });
});

describe("PageQuery", () => {
  it("defaults and bounds the limit", () => {
    expect(PageQuery.parse({}).limit).toBe(20);
    expect(PageQuery.parse({ limit: "50" }).limit).toBe(50);
    expect(PageQuery.safeParse({ limit: 1000 }).success).toBe(false);
  });
  it("rejects injection-shaped sort fields", () => {
    expect(PageQuery.safeParse({ sort: "name; drop table x" }).success).toBe(false);
    expect(PageQuery.parse({ sort: "-createdAt" }).sort).toBe("-createdAt");
  });
});

describe("ErrorResponse", () => {
  it("has an HTTP status for every code", () => {
    for (const c of ErrorCode.options) expect(HTTP_STATUS_FOR[c]).toBeGreaterThanOrEqual(400);
  });
  it("requires requestId", () => {
    expect(ErrorResponse.safeParse({ code: "not_found", message: "x" }).success).toBe(false);
  });
});
