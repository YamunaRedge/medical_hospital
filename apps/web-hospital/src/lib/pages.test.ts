import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./api", () => ({ get: vi.fn(), ApiNotFound: class extends Error {} }));

const { headOf, pageMeta, sectionsOf } = await import("./pages");
const { STATIC_ROUTES, NOINDEX } = await import("./routes");
const { schemeHref } = await import("./links");
const { groupLabel } = await import("./format");

const page = {
  key: "hospital.t",
  titleTe: "శీర్షిక",
  titleEn: "Title",
  updatedAt: "2026-11-06T00:00:00.000Z",
  blocks: [
    { key: "hospital.t.head", type: "plain" as const, te: "తెలుగు శీర్షిక\nసారాంశం", en: "English title\nOne line\nsummary", sortOrder: 0, updatedAt: "" },
    { key: "hospital.t.story", type: "plain" as const, te: "క\r\n\r\nఒకటి\n\nరెండు", en: "Story\n\nFirst para.\n\n\nSecond para.", sortOrder: 1, updatedAt: "" },
    { key: "hospital.t.list", type: "list" as const, te: "జాబితా\nఅ\n\nఆ", en: "Bring\n  Aadhaar  \n\nOld reports", sortOrder: 2, updatedAt: "" },
  ],
};

describe("information page text (admin-edited plain text, never HTML)", () => {
  it("takes the title and summary from the head block", () => {
    expect(headOf(page, "en")).toEqual({ title: "English title", summary: "One line summary" });
    expect(headOf(page, "te")).toEqual({ title: "తెలుగు శీర్షిక", summary: "సారాంశం" });
    expect(headOf({ ...page, blocks: [] }, "en")).toEqual({ title: "Title", summary: "" });
  });

  it("splits plain blocks into a heading and paragraphs, and list blocks into items (CRLF and blank lines tolerated)", () => {
    const en = sectionsOf(page, "en");
    expect(en.map((s) => s.id)).toEqual(["story", "list"]);
    expect(en[0]).toMatchObject({ kind: "plain", heading: "Story", paragraphs: ["First para.", "Second para."] });
    expect(en[1]).toMatchObject({ kind: "list", heading: "Bring", items: ["Aadhaar", "Old reports"] });
    expect(sectionsOf(page, "te")[0]).toMatchObject({ heading: "క", paragraphs: ["ఒకటి", "రెండు"] });
  });

  it("keeps markup as text (rendered by React as text nodes)", () => {
    const evil = { ...page, blocks: [{ ...page.blocks[1]!, en: "<img src=x onerror=alert(1)>\n\n<script>x</script>" }] };
    expect(sectionsOf(evil, "en")[0]).toMatchObject({ heading: "<img src=x onerror=alert(1)>", paragraphs: ["<script>x</script>"] });
  });

  it("gives every page a canonical URL and te/en/x-default alternates", () => {
    expect(pageMeta("en", "/about", "About").alternates).toEqual({ canonical: "/en/about", languages: { te: "/te/about", en: "/en/about", "x-default": "/te/about" } });
  });
});

describe("route list and links", () => {
  it("lists every page once, and never indexes personal or system pages", () => {
    expect(new Set(STATIC_ROUTES).size).toBe(STATIC_ROUTES.length);
    for (const p of NOINDEX) expect(STATIC_ROUTES).toContain(p);
    for (const p of ["/privacy", "/terms", "/disclaimer", "/consent-notice", "/data-request", "/accessibility", "/book-test", "/pharmacy", "/contact"]) expect(STATIC_ROUTES).toContain(p);
    // Careers is outside Phase 1 until CAREERS_LIVE is turned on.
    expect(STATIC_ROUTES).not.toContain("/careers");
  });
  it("sends Arogya Sri to its own page and other schemes to the shared template", () => {
    expect(schemeHref("te", "dr-ysr-aarogyasri")).toBe("/te/arogya-sri");
    expect(schemeHref("en", "esi")).toBe("/en/schemes/esi");
  });
  it("writes blood groups the usual way", () => {
    expect(["A_POS", "AB_NEG", "O_POS"].map(groupLabel)).toEqual(["A+", "AB-", "O+"]);
  });
});
