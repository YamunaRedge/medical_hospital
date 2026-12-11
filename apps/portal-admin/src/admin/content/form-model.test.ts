import { BannerInput, DepartmentInput, DoctorInput } from "@nmh/contracts";
import { describe, expect, it } from "vitest";
import { hhmm, isoToIst, istToIso, minutesOf } from "./doctor-timetable";
import { isoToIst as fIsoToIst, istToIso as fIstToIso, slugify, type FieldSpec } from "./fields";
import { changedLabels, normalize, validate } from "./form-model";
import { DEPARTMENTS, DOCTORS, FAQ_TOPICS, FAQS, PACKAGE_PURPOSES, POSTERS } from "./types";
import { itemForPath } from "../nav";

const fieldsOf = (ct: typeof DOCTORS) => ct.sections.flatMap((s) => s.fields);

describe("normalize", () => {
  const fields: FieldSpec[] = [
    { kind: "pair", base: "designation", label: "Designation" },
    { kind: "text", key: "registrationNo", label: "Reg" },
    { kind: "list", key: "expertise", label: "Expertise", itemLabel: "Area" },
    { kind: "list", key: "education", label: "Education", itemLabel: "Degree", withYear: true },
    { kind: "ref", key: "hodDoctorId", label: "Head", source: "doctors" },
  ];

  it("trims text, empties to null, drops blank list rows and keeps unknown keys", () => {
    const out = normalize(fields, {
      designationTe: "  ",
      designationEn: " Senior ",
      registrationNo: "",
      expertise: [{ te: " గుండె ", en: " Heart " }, { te: "", en: " " }],
      education: [{ te: "", en: "", year: null }],
      hodDoctorId: "",
      other: 5,
    });
    expect(out).toEqual({ designationTe: null, designationEn: "Senior", registrationNo: null, expertise: [{ te: "గుండె", en: "Heart" }], education: null, hodDoctorId: null, other: 5 });
  });
});

describe("validate with the shared contracts", () => {
  it("the defaults of a new doctor or department are not yet valid, with plain messages", () => {
    const d = validate(DoctorInput, normalize(fieldsOf(DOCTORS), DOCTORS.defaults));
    expect(d.ok).toBe(false);
    if (!d.ok) {
      expect(d.errors.nameEn).toBe("Required");
      expect(d.errors.departmentIds).toBe("Choose at least one");
      expect(d.errors.primaryDepartmentId).toBe("Required");
    }
    const dep = validate(DepartmentInput, normalize(fieldsOf(DEPARTMENTS), DEPARTMENTS.defaults));
    expect(dep.ok).toBe(false);
    if (!dep.ok) expect(dep.errors.slug).toBeTruthy();
  });

  it("a filled department passes; a Telugu/English half pair is refused", () => {
    const good = { ...DEPARTMENTS.defaults, slug: "cardiology", nameTe: "హృదయ", nameEn: "Cardiology", summaryTe: "సారాంశం", summaryEn: "Heart care" };
    expect(validate(DepartmentInput, normalize(fieldsOf(DEPARTMENTS), good)).ok).toBe(true);
    const half = validate(DepartmentInput, normalize(fieldsOf(DEPARTMENTS), { ...good, overviewEn: "Only English" }));
    expect(half.ok).toBe(false);
    if (!half.ok) expect(half.errors.overviewTe).toMatch(/both be filled/);
  });

  it("list row errors name the row", () => {
    const r = validate(DoctorInput, { ...DOCTORS.defaults, expertise: [{ te: "x", en: "" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.expertise).toMatch(/^Row 1: /);
  });
});

describe("changedLabels", () => {
  it("lists changed fields and ignores the order of id lists", () => {
    const f = fieldsOf(DOCTORS);
    const live = { nameTe: "a", nameEn: "A", departmentIds: ["x", "y"], aboutEn: null };
    expect(changedLabels(f, { ...live, departmentIds: ["y", "x"] }, live)).toEqual([]);
    expect(changedLabels(f, { ...live, aboutEn: "New" }, live)).toEqual(["About"]);
    expect(changedLabels(f, null, live)).toEqual([]);
  });
});

describe("packages, posters", () => {
  it("package purposes are exactly the ones the website has names for", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (l: string) => (JSON.parse(readFileSync(new URL(`../../../../../packages/ui/messages/${l}.json`, import.meta.url), "utf8")) as { packages: { purposes: Record<string, string> } }).packages.purposes;
    const keys = PACKAGE_PURPOSES.map((p) => p.value).sort();
    expect(keys).toEqual(Object.keys(read("en")).sort());
    expect(keys).toEqual(Object.keys(read("te")).sort());
  });

  it("FAQ topics are the website's; a general FAQ needs one, a department FAQ needs its department", async () => {
    const { readFileSync } = await import("node:fs");
    const groups = (JSON.parse(readFileSync(new URL("../../../../../packages/ui/messages/en.json", import.meta.url), "utf8")) as { faqs: { groups: Record<string, string> } }).faqs.groups;
    expect([...FAQ_TOPICS].sort()).toEqual(Object.keys(groups).sort());
    expect(FAQS.check!({ scope: "general", groupKey: "cardiology" })).toEqual({ groupKey: "Choose one of the topics" });
    expect(FAQS.check!({ scope: "general", groupKey: "billing" })).toEqual({});
    expect(FAQS.check!({ scope: "department", groupKey: "cardiology", departmentId: null })).toEqual({ departmentId: "Choose the department" });
  });

  it("poster rules: own pages only, a button needs both texts, the end after the start", () => {
    const ok = { ctaHref: "book_test", ctaLabelTe: "బుక్", ctaLabelEn: "Book" };
    expect(POSTERS.check!(ok)).toEqual({});
    expect(POSTERS.check!({})).toEqual({});
    expect(POSTERS.check!({ ...ok, ctaHref: "https://example.org" }).ctaHref).toMatch(/only pages of this website/);
    expect(POSTERS.check!({ ...ok, ctaHref: "/te/packages" }).ctaHref).toMatch(/Leave out \/te/);
    expect(POSTERS.check!({ ...ok, ctaLabelEn: null }).ctaLabelEn).toMatch(/Telugu and English/);
    expect(POSTERS.check!({ ctaLabelTe: "బుక్", ctaLabelEn: "Book" }).ctaHref).toMatch(/Choose what the button does/);
    expect(POSTERS.check!({ startsAt: "2026-12-02T00:00:00.000Z", endsAt: "2026-12-01T00:00:00.000Z" }).endsAt).toBeTruthy();
  });

  it("date-times: hospital time round trip; an impossible date gives null", () => {
    expect(fIstToIso("2026-12-01T09:30")).toBe("2026-12-01T04:00:00.000Z");
    expect(fIsoToIst("2026-12-01T04:00:00.000Z")).toBe("2026-12-01T09:30");
    expect(fIstToIso("20261-12-01T09:30")).toBeNull();
  });

  it("a poster button may be a path, an https link or a site action", () => {
    const base = { placement: "popup.poster", titleTe: "శీర్షిక", titleEn: "Title", sortOrder: 0 };
    for (const ctaHref of ["/packages", "https://example.org/x", "book_test", "book_appointment", "book_appointment:cardiology"]) expect(BannerInput.safeParse({ ...base, ctaHref }).success, ctaHref).toBe(true);
    for (const ctaHref of ["javascript:alert(1)", "book_appointment:Bad Slug", "http://x.org", "book_tests"]) expect(BannerInput.safeParse({ ...base, ctaHref }).success, ctaHref).toBe(false);
  });

  it("banner names and placement are optional, with professional defaults", () => {
    const minimal = BannerInput.parse({ sortOrder: 0 });
    expect(minimal.placement).toBe("popup.poster");
    expect(minimal.sortOrder).toBe(0);
    expect(minimal.carouselIntervalMs).toBe(5000);
    expect(minimal.carouselTransitionMs).toBe(1400);
    expect(minimal.carouselAutoplay).toBe(true);
    expect(minimal.carouselIndicators).toBe(false);
  });

  it("package items: blank rows are dropped and the rest numbered in order", () => {
    const out = normalize([{ kind: "items", key: "items", label: "Tests" }], { items: [{ groupTe: " రక్తం ", groupEn: "Blood", labelTe: "", labTestId: "" }, { groupTe: "", groupEn: "" }, { groupTe: "మూత్రం", groupEn: "Urine" }] });
    expect(out.items).toEqual([
      { labTestId: null, groupTe: "రక్తం", groupEn: "Blood", labelTe: null, labelEn: null, sortOrder: 0 },
      { labTestId: null, groupTe: "మూత్రం", groupEn: "Urine", labelTe: null, labelEn: null, sortOrder: 1 },
    ]);
  });
});

describe("helpers", () => {
  it("slugify makes a web address from an English name", () => {
    expect(slugify("Dr. Anil Kumar (MD)")).toBe("dr-anil-kumar-md");
    expect(slugify("  --  ")).toBe("");
    expect(slugify("a".repeat(100))).toHaveLength(80);
  });

  it("times: minutes <-> HH:MM and hospital time <-> ISO", () => {
    expect(hhmm(545)).toBe("09:05");
    expect(minutesOf("13:30")).toBe(810);
    expect(minutesOf("")).toBeNaN();
    expect(istToIso("2030-01-01T09:00")).toBe("2030-01-01T03:30:00.000Z");
    expect(isoToIst("2030-01-01T03:30:00.000Z")).toBe("2030-01-01T09:00");
  });

  it("an editor page belongs to its section (for access checks)", () => {
    expect(itemForPath("/content/doctors/abc")?.key).toBe("doctors");
    expect(itemForPath("/content/doctors")?.key).toBe("doctors");
    expect(itemForPath("/system/users/")?.key).toBe("users");
    expect(itemForPath("/nowhere")).toBeUndefined();
    expect(itemForPath("/")?.key).toBe("overview");
  });
});
