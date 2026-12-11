import { describe, expect, it } from "vitest";
import { clock, rupees, span, tel, tx, wa } from "./format";

describe("format helpers", () => {
  it("picks the te/en column, falling back to English", () => {
    const row = { nameTe: "హృద్రోగం", nameEn: "Cardiology", summaryEn: "Only English" };
    expect(tx(row, "name", "te")).toBe("హృద్రోగం");
    expect(tx(row, "name", "en")).toBe("Cardiology");
    expect(tx(row, "summary", "te")).toBe("Only English");
    expect(tx(row, "missing", "te")).toBe("");
  });

  it("formats paise as whole rupees with Indian grouping", () => {
    expect(rupees(99_900)).toBe("₹999");
    expect(rupees(12_345_600)).toBe("₹1,23,456");
    expect(rupees(null)).toBe("");
  });

  it("formats OPD minutes in plain words for both languages", () => {
    expect(clock(540, "en")).toBe("9:00 am");
    expect(clock(780, "en")).toBe("1:00 pm");
    expect(clock(540, "te")).toBe("ఉదయం 9:00");
    expect(clock(1140, "te")).toBe("రాత్రి 7:00");
    expect(span(600, 780, "en")).toBe("10:00 am - 1:00 pm");
  });

  it("builds tel: and WhatsApp links from sample-marked numbers", () => {
    expect(tel("0861-2300000 (sample)")).toBe("tel:08612300000");
    expect(tel(undefined)).toBe("tel:");
    expect(wa("91 90000 00000", "Hi there")).toBe("https://wa.me/919000000000?text=Hi%20there");
  });
});
