/**
 * Milestone 6 site endpoints: medicine catalogue + features (Pharmacy store), testimonials and
 * accreditations, camps (detail + registration with capacity), jobs (detail + signed-in
 * application with a resume upload), callback requests (public + reception), data requests.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newPatient, samplePdf, upload, type PatientAccount } from "./flows.ts";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("site");
let t: string;
let reception: Client;
let admin: Client;
let pat: PatientAccount;
let other: PatientAccount;
const ids: Record<string, string> = {};
const flag = "ENABLE_ONLINE_PHARMACY";
let flagBefore: boolean | null = null;

beforeAll(async () => {
  await h.start();
  t = h.tag;
  const now = new Date();
  const db = h.db;
  reception = await h.login(await h.createStaff(["reception"]), "portal_reception");
  admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
  pat = await newPatient(h, `Site Patient ${t}`);
  other = await newPatient(h, `Other Patient ${t}`);
  const later = (days: number) => new Date(now.getTime() + days * 86_400_000);
  const med = (n: string, extra: object) =>
    db.medicine.create({ data: { sku: `SITE-${t.toUpperCase()}-${n}`, slug: `sitemed-${n}-${t}`, genericName: `Sitemol ${t}`, brandName: `Zz Site ${n} ${t}`, brandNameTe: "సైట్", strength: "500 mg", form: "syrup", rxRequired: false, hsnCode: "30049099", gstRateBp: 1200, mrpPaise: 5_000, status: "published", publishedAt: now, mock: true, ...extra } });
  ids.medA = (await med("a", {})).id;
  ids.medB = (await med("b", { rxRequired: true })).id;
  ids.medDraft = (await med("c", { status: "draft", publishedAt: null })).id;
  await db.stockBatch.create({ data: { medicineId: ids.medA, batchNo: `S${t}`, expiryDate: later(200), qty: 7, costPaise: 1, mrpPaise: 5_000, mock: true } });
  await db.stockBatch.create({ data: { medicineId: ids.medB, batchNo: `X${t}`, expiryDate: later(-5), qty: 9, costPaise: 1, mrpPaise: 5_000, mock: true } }); // expired: not sellable
  await db.substitution.create({ data: { medicineId: ids.medA, substituteMedicineId: ids.medB, mock: true } });
  const camp = (slug: string, extra: object) =>
    db.camp.create({ data: { slug, titleEn: `Camp ${t}`, titleTe: "శిబిరం", descriptionEn: "x", descriptionTe: "x", venueEn: "School", venueTe: "బడి", townEn: "Kavali", townTe: "కావలి", startsAt: later(3), endsAt: later(3.3), status: "published", publishedAt: now, mock: true, ...extra } });
  ids.camp = (await camp(`sitecamp-${t}`, { capacity: 2 })).id;
  ids.campOver = (await camp(`sitecampover-${t}`, { startsAt: later(-3), endsAt: later(-2.8) })).id;
  const job = (slug: string, extra: object) =>
    db.job.create({ data: { slug, titleEn: `Staff nurse ${t}`, titleTe: "నర్సు", departmentEn: "Nursing", departmentTe: "నర్సింగ్", descriptionEn: "x", descriptionTe: "x", locationEn: "Nellore", locationTe: "నెల్లూరు", employmentType: "full_time", status: "published", publishedAt: now, mock: true, ...extra } });
  ids.job = (await job(`sitejob-${t}`, {})).id;
  ids.jobClosed = (await job(`sitejobclosed-${t}`, { closesAt: later(-1) })).id;
  ids.testimonialYes = (await db.testimonial.create({ data: { displayNameEn: `R ${t}`, displayNameTe: "ర", quoteEn: "Good care", quoteTe: "మంచి సేవ", consentGiven: true, consentRef: `MOCK-${t}`, status: "published", publishedAt: now, mock: true } })).id;
  ids.testimonialNo = (await db.testimonial.create({ data: { displayNameEn: `N ${t}`, displayNameTe: "న", quoteEn: "No consent", quoteTe: "లేదు", consentGiven: false, status: "draft", mock: true } })).id; // the DB refuses to publish it without consent (Testimonial_consent_chk)
  ids.accYes = (await db.accreditation.create({ data: { key: `yes-${t}`, nameEn: `Confirmed ${t}`, nameTe: "ధృవీకరించబడింది", issuerEn: "Body", issuerTe: "సంస్థ", confirmed: true, confirmedAt: now, mock: true } })).id;
  ids.accNo = (await db.accreditation.create({ data: { key: `no-${t}`, nameEn: `Unconfirmed ${t}`, nameTe: "కాదు", issuerEn: "Body", issuerTe: "సంస్థ", confirmed: false, mock: true } })).id;
  const cat = await db.serviceCategory.create({ data: { slug: `sitecat-${t}`, nameEn: "Site category", nameTe: "వర్గం", mock: true } });
  const lcat = await db.labCategory.create({ data: { slug: `sitelab-${t}`, nameEn: "Site lab", nameTe: "ల్యాబ్", mock: true } });
  ids.labTest = (await db.labTest.create({ data: { code: `SITE${t.toUpperCase()}`, slug: `sitetest-${t}`, categoryId: lcat.id, nameEn: `Site test ${t}`, nameTe: "పరీక్ష", sampleTypeEn: "Blood", sampleTypeTe: "రక్తం", turnaroundHours: 6, pricePaise: 30_000, status: "published", publishedAt: now, mock: true } })).id;
  ids.service = (await db.service.create({ data: { slug: `sitesvc-${t}`, categoryId: cat.id, nameEn: `Knee replacement ${t}`, nameTe: "మోకాలి మార్పిడి", summaryEn: "x", summaryTe: "x", status: "published", publishedAt: now, mock: true } })).id;
  flagBefore = (await db.featureFlag.findUnique({ where: { key: flag } }))?.enabled ?? null;
}, 120_000);

afterAll(async () => {
  // Leave the shared flag as it was (the dev database is used by the running site too).
  if (flagBefore === null) await h.db.featureFlag.deleteMany({ where: { key: flag } });
  else await h.db.featureFlag.update({ where: { key: flag }, data: { enabled: flagBefore } });
  await h.app.svc.cache.invalidate(["medicines"]);
  h.checkLogs();
  await h.stop();
});

const pub = () => h.client("web_hospital");

describe("medicine catalogue (Pharmacy store)", () => {
  it("lists published medicines only, with in-stock yes/no and never quantities", async () => {
    const r = await pub().get(`/v1/public/medicines?q=${encodeURIComponent(`Site`)}&limit=60&form=syrup`);
    expect(r.statusCode, r.body).toBe(200);
    const items = r.json<{ items: { id: string; inStock: boolean; mock?: unknown; onHand?: unknown; status?: unknown }[] }>().items.filter((i) => [ids.medA, ids.medB, ids.medDraft].includes(i.id));
    expect(items.map((i) => i.id).sort()).toEqual([ids.medA, ids.medB].sort());
    expect(items.find((i) => i.id === ids.medA)!.inStock).toBe(true);
    expect(items.find((i) => i.id === ids.medB)!.inStock).toBe(false); // only an expired batch
    for (const i of items) expect(i).not.toHaveProperty("onHand");
    for (const i of items) expect(i).not.toHaveProperty("mock");
  });

  it("pages with a cursor and filters by prescription need", async () => {
    const first = (await pub().get(`/v1/public/medicines?q=${encodeURIComponent(`Zz Site`)}&limit=1`)).json<{ items: { id: string }[]; nextCursor: string | null }>();
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).toBeTruthy();
    const second = (await pub().get(`/v1/public/medicines?q=${encodeURIComponent(`Zz Site`)}&limit=1&cursor=${first.nextCursor}`)).json<{ items: { id: string }[] }>();
    expect(second.items[0]!.id).not.toBe(first.items[0]!.id);
    const rx = (await pub().get(`/v1/public/medicines?q=${encodeURIComponent(`Zz Site`)}&rx=yes`)).json<{ items: { id: string; rxRequired: boolean }[] }>();
    expect(rx.items.every((i) => i.rxRequired)).toBe(true);
    expect((await pub().get("/v1/public/medicines?cursor=%%%")).statusCode).toBe(400);
  });

  it("shows one medicine with its substitutes; a draft is 404", async () => {
    const r = await pub().get(`/v1/public/medicines/sitemed-a-${t}`);
    expect(r.statusCode).toBe(200);
    const m = r.json<{ inStock: boolean; substitutes: { id: string; inStock: boolean }[] }>();
    expect(m.inStock).toBe(true);
    expect(m.substitutes).toEqual([expect.objectContaining({ id: ids.medB, inStock: false })]);
    expect((await pub().get(`/v1/public/medicines/sitemed-c-${t}`)).statusCode).toBe(404);
  });

  it("stock is live: a new batch shows as in stock at once, despite the catalogue cache", async () => {
    await pub().get(`/v1/public/medicines/sitemed-b-${t}`); // warm the cache
    await h.db.stockBatch.create({ data: { medicineId: ids.medB!, batchNo: `Y${t}`, expiryDate: new Date(Date.now() + 90 * 86_400_000), qty: 3, costPaise: 1, mrpPaise: 5_000, mock: true } });
    expect((await pub().get(`/v1/public/medicines/sitemed-b-${t}`)).json<{ inStock: boolean }>().inStock).toBe(true);
  });

  it("an edit by the pharmacy invalidates the cached catalogue", async () => {
    await pub().get(`/v1/public/medicines/sitemed-a-${t}`);
    const pharm = await h.login(await h.createStaff(["pharmacist"]), "portal_pharmacy");
    const e = await pharm.patch(`/v1/pharmacy/medicines/${ids.medA}`, { packSize: `Pack ${t}` });
    expect(e.statusCode, e.body).toBe(200);
    expect((await pub().get(`/v1/public/medicines/sitemed-a-${t}`)).json<{ packSize: string }>().packSize).toBe(`Pack ${t}`);
  });

  it("counts medicines per form", async () => {
    const r = (await pub().get("/v1/public/medicine-forms")).json<{ items: { form: string; count: number }[] }>();
    expect(r.items.find((i) => i.form === "syrup")!.count).toBeGreaterThanOrEqual(2);
  });

  it("reports the online-pharmacy switch as it is right now (no cache)", async () => {
    await h.db.featureFlag.upsert({ where: { key: flag }, create: { key: flag, enabled: false }, update: { enabled: false } });
    const off = await pub().get("/v1/public/features");
    expect(off.json()).toEqual({ onlinePharmacy: false });
    expect(off.headers["cache-control"]).toBe("no-store");
    expect((await admin.put(`/v1/admin/flags/${flag}`, { enabled: true })).statusCode).toBe(200);
    expect((await pub().get("/v1/public/features")).json()).toEqual({ onlinePharmacy: true });
  });
});

describe("information pages", () => {
  it("returns a published page with its published blocks in order; drafts stay hidden", async () => {
    const p = await h.db.page.create({ data: { key: `hospital.t${t}`, titleEn: "Test", titleTe: "పరీక్ష", status: "published", publishedAt: new Date(), mock: true } });
    await h.db.contentBlock.createMany({
      data: [
        { key: `hospital.t${t}.b`, pageId: p.id, type: "list", te: "శీర్షిక\nఒకటి", en: "Heading\nOne", sortOrder: 2, status: "published", publishedAt: new Date(), mock: true },
        { key: `hospital.t${t}.head`, pageId: p.id, type: "plain", te: "పరీక్ష\nసారాంశం", en: "Test\nSummary", sortOrder: 0, status: "published", publishedAt: new Date(), mock: true },
        { key: `hospital.t${t}.draft`, pageId: p.id, type: "plain", te: "x", en: "x", sortOrder: 1, status: "draft", mock: true },
      ],
    });
    const r = await pub().get(`/v1/public/pages/hospital.t${t}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json<{ blocks: { key: string }[] }>().blocks.map((b) => b.key)).toEqual([`hospital.t${t}.head`, `hospital.t${t}.b`]);
    expect((await pub().get(`/v1/public/pages/hospital.none${t}`)).statusCode).toBe(404);
    expect((await pub().get("/v1/public/pages/<script>")).statusCode).toBe(400);
  });
});

describe("trust content", () => {
  it("shows only consented patient stories", async () => {
    const items = (await pub().get("/v1/public/testimonials")).json<{ items: { id: string }[] }>().items.map((i) => i.id);
    expect(items).toContain(ids.testimonialYes);
    expect(items).not.toContain(ids.testimonialNo);
  });
  it("shows only confirmed accreditations", async () => {
    const items = (await pub().get("/v1/public/accreditations")).json<{ items: { id: string }[] }>().items.map((i) => i.id);
    expect(items).toContain(ids.accYes);
    expect(items).not.toContain(ids.accNo);
  });
});

describe("health camps", () => {
  it("shows a camp and registers people up to its capacity, once per mobile", async () => {
    const c = pub();
    const d = (await c.get(`/v1/public/camps/sitecamp-${t}`)).json<{ registered: number; full: boolean; capacity: number }>();
    expect(d).toMatchObject({ registered: 0, full: false, capacity: 2 });
    const m1 = h.uniqueMobile();
    const r1 = await c.post(`/v1/public/camps/sitecamp-${t}/registrations`, { consent: true, name: "Lakshmi", mobile: m1, ageYears: 52 });
    expect(r1.statusCode, r1.body).toBe(201);
    const dup = await c.post(`/v1/public/camps/sitecamp-${t}/registrations`, { consent: true, name: "Lakshmi", mobile: `+91 ${m1}` });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ details: { reason: "already_registered" } });
    expect((await c.post(`/v1/public/camps/sitecamp-${t}/registrations`, { consent: true, name: "Ravi", mobile: h.uniqueMobile() })).statusCode).toBe(201);
    const full = await c.post(`/v1/public/camps/sitecamp-${t}/registrations`, { consent: true, name: "Third", mobile: h.uniqueMobile() });
    expect(full.statusCode).toBe(409);
    expect((await c.get(`/v1/public/camps/sitecamp-${t}`)).json()).toMatchObject({ registered: 2, full: true });
    expect(await h.auditRows({ action: "camp.register", after: { path: ["campId"], equals: ids.camp } })).toHaveLength(2);
    expect(await h.db.outboxEvent.count({ where: { type: "camp.registered", payload: { path: ["campId"], equals: ids.camp } } })).toBe(2);
  });
  it("refuses a camp that is over, an unknown camp, and bad input", async () => {
    expect((await pub().post(`/v1/public/camps/sitecampover-${t}/registrations`, { consent: true, name: "Late", mobile: h.uniqueMobile() })).statusCode).toBe(409);
    expect((await pub().post(`/v1/public/camps/nope-${t}/registrations`, { consent: true, name: "X", mobile: h.uniqueMobile() })).statusCode).toBe(404);
    expect((await pub().post(`/v1/public/camps/sitecamp-${t}/registrations`, { consent: true, name: "X", mobile: "12345" })).statusCode).toBe(400);
    expect((await pub().post(`/v1/public/camps/sitecamp-${t}/registrations`, { consent: true, name: "X", mobile: h.uniqueMobile(), mock: true })).statusCode).toBe(400);
  });
});

describe("careers", () => {
  it("shows an open job; a closed one says so", async () => {
    expect((await pub().get(`/v1/public/jobs/sitejob-${t}`)).json()).toMatchObject({ open: true, titleEn: `Staff nurse ${t}` });
    expect((await pub().get(`/v1/public/jobs/sitejobclosed-${t}`)).json()).toMatchObject({ open: false });
    expect((await pub().get(`/v1/public/jobs/nope-${t}`)).statusCode).toBe(404);
  });

  it.skip("[careers deferred by owner 2026-11-15, see KNOWN_ISSUES] an applicant signs in with the SMS code, uploads a CV and applies once", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_patient");
    expect((await c.post(`/v1/public/jobs/sitejob-${t}/applications`, { name: "Padma", resumeFileId: "x" })).statusCode).toBe(401);
    const code = await h.otpFor(c, mobile);
    expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(200);
    const cv = await upload(h, c, "resume", "application/pdf", samplePdf(`cv ${t}`));
    const ok = await c.post(`/v1/public/jobs/sitejob-${t}/applications`, { name: "Padma", email: "padma@example.com", resumeFileId: cv, coverNote: "Five years in ICU." });
    expect(ok.statusCode, ok.body).toBe(201);
    const row = await h.db.jobApplication.findUniqueOrThrow({ where: { id: ok.json<{ id: string }>().id } });
    expect(row).toMatchObject({ mobile, resumeFileId: cv, status: "received" });
    expect((await c.post(`/v1/public/jobs/sitejob-${t}/applications`, { name: "Padma", resumeFileId: cv })).json()).toMatchObject({ details: { reason: "already_applied" } });
    expect((await c.post(`/v1/public/jobs/sitejobclosed-${t}/applications`, { name: "Padma", resumeFileId: cv })).statusCode).toBe(409);
  });

  it.skip("[careers deferred by owner 2026-11-15, see KNOWN_ISSUES] someone else's file, or a file of another kind, is not found", async () => {
    const theirs = await upload(h, other.c, "resume", "application/pdf", samplePdf(`other ${t}`));
    expect((await pat.c.post(`/v1/public/jobs/sitejob-${t}/applications`, { name: "Not mine", resumeFileId: theirs })).statusCode).toBe(404);
    const rx = await upload(h, pat.c, "prescription", "application/pdf", samplePdf(`rx ${t}`));
    expect((await pat.c.post(`/v1/public/jobs/sitejob-${t}/applications`, { name: "Wrong kind", resumeFileId: rx })).statusCode).toBe(404);
  });
});

describe("callback requests", () => {
  it("a visitor asks for an exact estimate; reception sees it and calls back", async () => {
    const mobile = h.uniqueMobile();
    const r = await pub().post("/v1/public/callbacks", { consent: true, kind: "estimate", name: "Subbaiah", mobile, town: "Gudur", serviceId: ids.service, message: "Knee replacement cost?", locale: "te" });
    expect(r.statusCode, r.body).toBe(201);
    const cb = r.json<{ id: string; refCode: string }>();
    expect(cb.refCode).toMatch(/^CB[A-Z0-9]{6}$/);
    expect(await h.db.outboxEvent.count({ where: { type: "callback.requested", aggregateId: cb.id } })).toBe(1);
    const ev = await h.db.outboxEvent.findFirstOrThrow({ where: { aggregateId: cb.id } });
    expect(JSON.stringify(ev.payload)).not.toContain(mobile); // no personal data in events
    const list = (await reception.get("/v1/callbacks?limit=50&status=received")).json<{ items: { id: string; mobile: string; service: { id: string } | null }[] }>();
    expect(list.items.find((i) => i.id === cb.id)).toMatchObject({ mobile, service: { id: ids.service } });
    const done = await reception.patch(`/v1/callbacks/${cb.id}`, { status: "closed", note: "Estimate shared on call" });
    expect(done.statusCode).toBe(200);
    expect((await reception.patch(`/v1/callbacks/${cb.id}`, { status: "called" })).statusCode).toBe(409);
    expect(await h.auditRows({ action: "callback.update", entityId: cb.id })).toHaveLength(1);
  });
  it("validates input and keeps the list for staff", async () => {
    expect((await pub().post("/v1/public/callbacks", { consent: true, kind: "estimate", name: "X", mobile: "99" })).statusCode).toBe(400);
    expect((await pub().post("/v1/public/callbacks", { consent: true, kind: "gossip", name: "X", mobile: h.uniqueMobile() })).statusCode).toBe(400);
    expect((await pub().post("/v1/public/callbacks", { consent: true, kind: "contact", name: "X", mobile: h.uniqueMobile(), serviceId: `none${t}` })).statusCode).toBe(404);
    expect((await pub().get("/v1/callbacks")).statusCode).toBe(401);
    expect((await pat.c.get("/v1/callbacks")).statusCode).toBe(403);
  });
});

describe("consent on public forms", () => {
  it("callback and camp forms need the consent tick, and record when it was given", async () => {
    expect((await pub().post("/v1/public/callbacks", { kind: "contact", name: "No tick", mobile: h.uniqueMobile() })).statusCode).toBe(400);
    expect((await pub().post("/v1/public/callbacks", { kind: "contact", name: "No tick", mobile: h.uniqueMobile(), consent: false })).statusCode).toBe(400);
    const cb = await pub().post("/v1/public/callbacks", { consent: true, kind: "contact", name: "Ticked", mobile: h.uniqueMobile() });
    expect((await h.db.callbackRequest.findUniqueOrThrow({ where: { id: cb.json<{ id: string }>().id } })).consentAt).toBeInstanceOf(Date);
    expect((await pub().post(`/v1/public/camps/sitecampover-${t}/registrations`, { name: "No tick", mobile: h.uniqueMobile() })).statusCode).toBe(400);
  });
});

describe("Book Test store: lab collection times come from the server", () => {
  const tomorrow = () => new Date(Date.now() + 5.5 * 3600_000 + 86_400_000).toISOString().slice(0, 10);
  const slotsOn = async (date: string) => (await pub().get(`/v1/stores/lab/slots?date=${date}`)).json<{ slots: { start: string; free: number }[]; lastDate: string }>();

  it("offers the grid from the settings (MOCK defaults: 7 am - 8:30 pm IST, every 30 minutes) and nothing outside the window", async () => {
    const d = await slotsOn(tomorrow());
    expect(d.slots[0]!.start).toBe(new Date(`${tomorrow()}T07:00:00+05:30`).toISOString());
    expect(d.slots.at(-1)!.start).toBe(new Date(`${tomorrow()}T20:30:00+05:30`).toISOString());
    expect(d.slots).toHaveLength(28);
    expect((await slotsOn("2020-01-01")).slots).toEqual([]);
    const far = new Date(Date.parse(`${d.lastDate}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    expect((await slotsOn(far)).slots).toEqual([]);
    expect((await pub().get("/v1/stores/lab/slots?date=tomorrow")).statusCode).toBe(400);
  });

  it("refuses a checkout without a slot, off the grid, at night or past the window; a full slot is 409; the optional test slip is kept", async () => {
    const c = pat.c;
    const add = () => c.post("/v1/stores/lab/cart/items", { labTestId: ids.labTest });
    await add();
    const date = tomorrow();
    for (const slotStart of [undefined, new Date(`${date}T07:10:00+05:30`).toISOString(), new Date(`${date}T03:00:00+05:30`).toISOString(), new Date(Date.now() + 60 * 86_400_000).toISOString()]) {
      const r = await c.post("/v1/stores/lab/checkout", { payMode: "counter", contactName: "Test Patient", ...(slotStart ? { slotStart } : {}) });
      expect(r.statusCode, `${slotStart}: ${r.body}`).toBe(400);
      expect(r.json()).toMatchObject({ details: { field: "slotStart" } });
    }
    // Fill one slot to its places (default 6) with orders already booked there.
    const full = new Date(`${date}T19:30:00+05:30`);
    for (let i = 0; i < 6; i++) await h.db.labOrder.create({ data: { orderNo: `L-SITE-${t}-${i}`, patientId: other.patientId, source: "store", slotStart: full, status: "scheduled", mock: true } });
    expect((await slotsOn(date)).slots.find((s) => s.start === full.toISOString())!.free).toBe(0);
    const taken = await c.post("/v1/stores/lab/checkout", { payMode: "counter", contactName: "Test Patient", slotStart: full.toISOString() });
    expect(taken.statusCode).toBe(409);
    expect(taken.json()).toMatchObject({ details: { reason: "slot_full" } });
    // A free slot works, and a doctor's test slip (purpose prescription) is stored on the lab order.
    const slip = await upload(h, c, "prescription", "application/pdf", samplePdf(`slip ${t}`));
    const slot = (await slotsOn(date)).slots.find((s) => s.free > 0)!.start;
    const ok = await c.post("/v1/stores/lab/checkout", { payMode: "counter", contactName: "Test Patient", slotStart: slot, rxFileId: slip });
    expect(ok.statusCode, ok.body).toBe(201);
    const lo = await h.db.labOrder.findUniqueOrThrow({ where: { id: ok.json<{ labOrders: { id: string }[] }>().labOrders[0]!.id } });
    expect(lo).toMatchObject({ rxFileId: slip, slotStart: new Date(slot) });
    // ...and the lab sees it on the order.
    const lab = await h.login(await h.createStaff(["lab"]), "portal_lab");
    expect((await lab.get(`/v1/lab/orders/${lo.id}`)).json<{ rxFileId: string | null }>().rxFileId).toBe(slip);
    // The lab can open that slip, but not a prescription upload no lab order uses (e.g. a pharmacy Rx).
    expect((await lab.get(`/v1/files/${slip}`)).statusCode).toBe(200);
    const loose = await upload(h, c, "prescription", "application/pdf", samplePdf(`loose ${t}`));
    expect((await lab.get(`/v1/files/${loose}`)).statusCode).toBe(404);
    // The patient's "My orders" list links each store order to its tracking page.
    const mine = (await c.get("/v1/my/lab-orders")).json<{ items: { id: string; source: string; storeOrderId: string | null }[] }>().items;
    expect(mine.find((o) => o.id === lo.id)).toMatchObject({ source: "store", storeOrderId: ok.json<{ id: string }>().id });
    // Someone else's file is refused.
    await add();
    const theirs = await upload(h, other.c, "prescription", "application/pdf", samplePdf(`theirs ${t}`));
    expect((await c.post("/v1/stores/lab/checkout", { payMode: "counter", contactName: "Test Patient", slotStart: slot, rxFileId: theirs })).statusCode).toBe(404);
  });

  it("sets a medicine line's quantity in one call; a test stays at 1", async () => {
    const c = h.client("web_hospital");
    const cart = (await c.post("/v1/stores/pharmacy/cart/items", { medicineId: ids.medA, qty: 2 })).json<{ items: { id: string; qty: number }[] }>();
    const line = cart.items[0]!;
    expect((await c.patch(`/v1/stores/pharmacy/cart/items/${line.id}`, { qty: 5 })).json<{ items: { qty: number }[] }>().items[0]!.qty).toBe(5);
    expect((await c.patch(`/v1/stores/pharmacy/cart/items/${line.id}`, { qty: 0 })).statusCode).toBe(400);
    expect((await h.client("web_hospital").patch(`/v1/stores/pharmacy/cart/items/${line.id}`, { qty: 3 })).statusCode).toBe(400); // no cart session: not this cart
    const lab = (await c.post("/v1/stores/lab/cart/items", { labTestId: ids.labTest })).json<{ items: { id: string }[] }>();
    expect((await c.patch(`/v1/stores/lab/cart/items/${lab.items[0]!.id}`, { qty: 2 })).statusCode).toBe(400);
  });
});

describe("parallel duplicates are settled by the database", () => {
  it("two parallel data requests of one type: one is created, the other is told it is already open", async () => {
    const p = await newPatient(h, `Parallel ${t}`);
    const rs = await Promise.all([p.c.post("/v1/my/data-requests", { type: "delete" }), p.c.post("/v1/my/data-requests", { type: "delete" })]);
    expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(await h.db.dataRequest.count({ where: { patientId: p.patientId, type: "delete" } })).toBe(1);
  });
  it.skip("[careers deferred by owner 2026-11-15, see KNOWN_ISSUES] two parallel applications for one job: one is created, the other is 'already applied'", async () => {
    const p = await newPatient(h, `Applicant ${t}`);
    const cv = await upload(h, p.c, "resume", "application/pdf", samplePdf(`cv2 ${t}`));
    const rs = await Promise.all([0, 1].map(() => p.c.post(`/v1/public/jobs/sitejob-${t}/applications`, { name: "Twin", resumeFileId: cv })));
    expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(rs.find((r) => r.statusCode === 409)!.json()).toMatchObject({ details: { reason: "already_applied" } });
  });
});

describe("data requests (privacy page form)", () => {
  it("a patient asks for their data; it is due in 30 days and shows in their list", async () => {
    const r = await pat.c.post("/v1/my/data-requests", { type: "export", details: "All my reports, please." });
    expect(r.statusCode, r.body).toBe(201);
    const d = r.json<{ id: string; refCode: string; dueAt: string; patientId: string }>();
    expect(d.refCode).toMatch(/^DR[A-Z0-9]{7}$/);
    expect(d.patientId).toBe(pat.patientId);
    const days = (Date.parse(d.dueAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
    expect((await pat.c.post("/v1/my/data-requests", { type: "export" })).json()).toMatchObject({ details: { reason: "already_open", refCode: d.refCode } });
    expect((await pat.c.get("/v1/my/data-requests")).json<{ items: { id: string }[] }>().items.map((i) => i.id)).toContain(d.id);
    expect((await other.c.get("/v1/my/data-requests")).json<{ items: { id: string }[] }>().items.map((i) => i.id)).not.toContain(d.id);
    expect(await h.db.outboxEvent.count({ where: { type: "datarequest.received", aggregateId: d.id } })).toBe(1);
  });
  it("refuses another patient's record, a correction without details, staff accounts and anonymous calls", async () => {
    expect((await pat.c.post("/v1/my/data-requests", { type: "delete", patientId: other.patientId })).statusCode).toBe(404);
    expect((await pat.c.post("/v1/my/data-requests", { type: "correct" })).statusCode).toBe(400);
    expect((await reception.post("/v1/my/data-requests", { type: "export" })).statusCode).toBe(403);
    expect((await pub().post("/v1/my/data-requests", { type: "export" })).statusCode).toBe(401);
    expect((await pat.c.post("/v1/my/data-requests", { type: "export", mock: true })).statusCode).toBe(400);
  });
});
