import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("patients");
let reception: Client;

async function patientAccount() {
  const mobile = h.uniqueMobile();
  const c = h.client("portal_patient");
  const code = await h.otpFor(c, mobile);
  expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(200);
  return { c, mobile };
}

beforeAll(async () => {
  await h.start();
  reception = await h.login(await h.createStaff(["reception"]), "portal_reception");
});
afterAll(async () => {
  h.checkLogs();
  await h.stop();
});

describe("registration and duplicate detection", () => {
  it("UHID format; same mobile + similar name -> 409 duplicate_suspected with candidates; staff may confirm a different person", async () => {
    const mobile = h.uniqueMobile();
    const a = await reception.post("/v1/patients", { name: "Ramesh Kumar", mobile, dob: "1980-02-02", gender: "male" });
    expect(a.statusCode).toBe(201);
    const p = a.json<{ id: string; uhid: string }>();
    expect(p.uhid).toMatch(/^NMH-\d{4}-\d{6}$/);
    for (const name of ["Ramesh Kumar", "ramesh  kumar", "Ramesh Kumaar"]) {
      const d = await reception.post("/v1/patients", { name, mobile });
      expect(d.statusCode, name).toBe(409);
      expect(d.json()).toMatchObject({ code: "duplicate_suspected", details: { candidates: [expect.objectContaining({ id: p.id, uhid: p.uhid })] } });
    }
    // a different person on the same family phone is not a duplicate
    expect((await reception.post("/v1/patients", { name: "Lakshmi Devi", mobile })).statusCode).toBe(201);
    // a twin with a similar name: staff confirm
    const twin = await reception.post("/v1/patients", { name: "Ramesh Kumar", mobile, confirmNotDuplicate: true });
    expect(twin.statusCode).toBe(201);
    expect(await h.db.outboxEvent.count({ where: { type: "patient.created", aggregateId: twin.json<{ id: string }>().id } })).toBe(1);
    const audit = await h.auditRows({ action: "patient.create", entityId: twin.json<{ id: string }>().id });
    expect(audit[0]!.after).toMatchObject({ viaDuplicateOverride: true });
  });

  it("same date of birth tightens the match (similar name + same DOB is caught)", async () => {
    const mobile = h.uniqueMobile();
    await reception.post("/v1/patients", { name: "Venkata Subbaiah", mobile, dob: "1955-07-07" });
    const d = await reception.post("/v1/patients", { name: "V Subbaiah", mobile, dob: "1955-07-07" });
    expect(d.json()).toMatchObject({ code: "duplicate_suspected" });
  });

  it("a patient account registers itself with its own mobile only, and cannot override duplicates", async () => {
    const { c, mobile } = await patientAccount();
    expect((await c.post("/v1/patients", { name: "Self Person", mobile: h.uniqueMobile() })).statusCode).toBe(400);
    const me = await c.post("/v1/patients", { name: "Self Person", mobile });
    expect(me.statusCode).toBe(201);
    expect((await c.get("/v1/auth/me")).json()).toMatchObject({ patientId: me.json<{ id: string }>().id });
    const dup = await c.post("/v1/patients", { name: "Self Person", mobile, confirmNotDuplicate: true });
    expect(dup.statusCode).toBe(409);
    // a family member on the same phone becomes a linked record
    const kid = await c.post("/v1/patients", { name: "Little One", mobile, dob: "2018-01-01" });
    expect(kid.statusCode).toBe(201);
    const fam = (await c.get(`/v1/patients/${me.json<{ id: string }>().id}/family`)).json<{ items: { patient: { id: string } }[] }>();
    expect(fam.items.map((f) => f.patient.id)).toContain(kid.json<{ id: string }>().id);
  });

  it("IDOR: one patient cannot read another's record or consents (404); staff search finds by mobile and UHID", async () => {
    const a = await patientAccount();
    const pa = (await a.c.post("/v1/patients", { name: "Owner A", mobile: a.mobile })).json<{ id: string; uhid: string }>();
    const b = await patientAccount();
    expect((await b.c.get(`/v1/patients/${pa.id}`)).statusCode).toBe(404);
    expect((await b.c.get(`/v1/patients/${pa.id}/consents`)).statusCode).toBe(404);
    expect((await b.c.post(`/v1/patients/${pa.id}/consents`, { purpose: "marketing", textVersion: "marketing.v1", locale: "te", channel: "web" })).statusCode).toBe(404);
    expect((await b.c.get("/v1/patients?q=Owner")).statusCode).toBe(403);
    expect((await reception.get(`/v1/patients?mobile=${a.mobile}`)).json<{ items: { id: string }[] }>().items.map((x) => x.id)).toContain(pa.id);
    expect((await reception.get(`/v1/patients?q=${pa.uhid}`)).json<{ items: { id: string }[] }>().items.map((x) => x.id)).toEqual([pa.id]);
  });
});

describe("consents (DPDP)", () => {
  it("stores purpose, notice version, locale and channel; re-consent closes the previous one; withdraw is recorded", async () => {
    const { c, mobile } = await patientAccount();
    const p = (await c.post("/v1/patients", { name: "Consent Person", mobile })).json<{ id: string }>();
    const notices = (await h.client("web_hospital").get("/v1/patients/consent-notices")).json<{ items: { purpose: string; textVersion: string; te: string; en: string }[] }>();
    const wa = notices.items.find((n) => n.purpose === "communication_whatsapp")!;
    expect(wa.te).toMatch(/WhatsApp/);
    const r = await c.post(`/v1/patients/${p.id}/consents`, { purpose: "communication_whatsapp", textVersion: wa.textVersion, locale: "te", channel: "portal" });
    expect(r.statusCode).toBe(200);
    expect(r.json<{ items: unknown[] }>().items[0]).toMatchObject({ purpose: "communication_whatsapp", textVersion: "communication_whatsapp.v1", locale: "te", channel: "portal", active: true, withdrawnAt: null });
    const row = await h.db.consent.findFirstOrThrow({ where: { patientId: p.id, purpose: "communication_whatsapp", active: true } });
    expect(row).toMatchObject({ textVersion: "communication_whatsapp.v1", locale: "te", channel: "portal" });
    expect(row.givenAt).toBeInstanceOf(Date);
    // giving it again closes the old row (history kept)
    await c.post(`/v1/patients/${p.id}/consents`, { purpose: "communication_whatsapp", textVersion: wa.textVersion, locale: "en", channel: "portal" });
    expect(await h.db.consent.count({ where: { patientId: p.id, purpose: "communication_whatsapp" } })).toBe(2);
    expect(await h.db.consent.count({ where: { patientId: p.id, purpose: "communication_whatsapp", active: true } })).toBe(1);
    const w = await c.post(`/v1/patients/${p.id}/consents/communication_whatsapp/withdraw`);
    expect(w.json<{ items: { active: boolean; withdrawnAt: string | null }[] }>().items.every((x) => !x.active && x.withdrawnAt)).toBe(true);
    expect((await h.auditRows({ action: { startsWith: "patient.consent." }, actorUserId: (await c.get("/v1/auth/me")).json<{ userId: string }>().userId })).map((a) => a.action)).toEqual(["patient.consent.give", "patient.consent.give", "patient.consent.withdraw"]);
    expect(await h.db.outboxEvent.count({ where: { type: "patient.consent.changed", aggregateId: p.id } })).toBe(3);
  });

  it("an unknown notice version is refused", async () => {
    const { c, mobile } = await patientAccount();
    const p = (await c.post("/v1/patients", { name: "Version Person", mobile })).json<{ id: string }>();
    expect((await c.post(`/v1/patients/${p.id}/consents`, { purpose: "marketing", textVersion: "marketing.v9", locale: "te", channel: "web" })).statusCode).toBe(400);
  });
});

describe("partial updates", () => {
  it("PATCHing one field leaves every other stored field unchanged (no defaults re-applied)", async () => {
    const mobile = h.uniqueMobile();
    const full = {
      name: "Full Record",
      nameTe: "పూర్తి రికార్డు",
      dob: "1975-03-04",
      gender: "female",
      mobile,
      altMobile: h.uniqueMobile(),
      email: "full.record@example.com",
      addressLine: "12-3, Main Road",
      villageTown: "Kovur",
      district: "Nellore",
      pincode: "524137",
      preferredLocale: "en",
    };
    const p = (await reception.post("/v1/patients", full)).json<{ id: string }>();
    const before = await h.db.patient.findUniqueOrThrow({ where: { id: p.id } });
    expect((await reception.patch(`/v1/patients/${p.id}`, { villageTown: "Buchireddypalem" })).statusCode).toBe(200);
    const after = await h.db.patient.findUniqueOrThrow({ where: { id: p.id } });
    expect(after.villageTown).toBe("Buchireddypalem");
    for (const k of ["name", "nameTe", "dob", "gender", "mobile", "altMobile", "email", "addressLine", "district", "pincode", "preferredLocale", "uhid"] as const) {
      expect(after[k], k).toEqual(before[k]);
    }
  });
});

describe("staff edits", () => {
  it("patient updates are audited with before/after; a patient cannot change their mobile online", async () => {
    const { c, mobile } = await patientAccount();
    const p = (await c.post("/v1/patients", { name: "Edit Person", mobile })).json<{ id: string }>();
    expect((await c.patch(`/v1/patients/${p.id}`, { villageTown: "Kavali" })).json()).toMatchObject({ villageTown: "Kavali" });
    expect((await c.patch(`/v1/patients/${p.id}`, { mobile: h.uniqueMobile() })).statusCode).toBe(403);
    const audit = await h.auditRows({ action: "patient.update", entityId: p.id });
    expect(audit[0]).toMatchObject({ before: { villageTown: null }, after: { villageTown: "Kavali" } });
  });
});
