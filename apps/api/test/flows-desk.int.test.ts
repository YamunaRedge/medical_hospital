/**
 * Linkage flows 7, 8, 9, 11, 12 and 13 (BUILD_PROMPT §8) end to end with real events, plus the
 * blood bank. Flow 14 (branding, language toggle, cross-site navigation) is UI-only and is
 * verified with the frontends (M5+).
 */
import { createHmac } from "node:crypto";
import type { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFixtures, morningTomorrow, newPatient, sentTo, startWorker, until, type Fixtures, type PatientAccount, type RunningWorker } from "./flows.ts";
import { Harness, type Client, type TestUser } from "./harness.ts";

const h = new Harness("flows-desk");
let fx: Fixtures;
let worker: RunningWorker;
let today: string;
let reception: Client;
let admin: Client;
let adminUser: TestUser;
let referrer: Client;
let referrerMobile: string;
let pat: PatientAccount;
let sub: Redis;
const alerts: { kind: string; [k: string]: unknown }[] = [];
const dutyMobile = "9000000108";

beforeAll(async () => {
  const since = new Date();
  await h.start();
  today = morningTomorrow(h);
  fx = await createFixtures(h, today);
  worker = await startWorker(h, since);
  sub = h.redis.duplicate();
  await sub.subscribe(`${h.prefix}alerts:reception.alerts`);
  sub.on("message", (_c, m) => alerts.push(JSON.parse(m) as { kind: string }));
  reception = await h.login(await h.createStaff(["reception"]), "portal_reception");
  adminUser = await h.createStaff(["admin"]);
  admin = await h.login(adminUser, "portal_admin");
  referrerMobile = h.uniqueMobile();
  const ref = await h.db.referrer.create({ data: { kind: "doctor", name: `Dr Referrer ${h.tag}`, town: "Kavali", mobile: referrerMobile, mock: true } });
  const ru = await h.createStaff(["referrer"]);
  await h.db.user.update({ where: { id: ru.id }, data: { referrerId: ref.id } });
  referrer = await h.login(ru, "portal_referrer");
  pat = await newPatient(h, `Ramanamma ${h.tag}`);
  h.track.settings.add("phones.ambulance_duty");
  expect((await admin.put("/v1/admin/settings/phones.ambulance_duty", { value: dutyMobile, isPublic: false, secret: false })).statusCode).toBe(200);
}, 120_000);

afterAll(async () => {
  sub?.disconnect();
  await worker?.stop();
  h.checkLogs();
  await h.stop();
});

describe.sequential("linkage flows: front desk, admin, college, analytics", () => {
  it("flow 7: an ambulance request alerts reception (SSE, with sound) and SMSes the duty phone; status updates reach the requester", async () => {
    const pub = h.client("web_hospital");
    const r = await pub.post("/v1/ambulance/requests", { callerName: "Subba Reddy", callerMobile: pat.mobile, locationText: "Kavali bypass, near the toll gate", landmark: "petrol bunk", condition: "road accident" });
    expect(r.statusCode, r.body).toBe(201);
    const req = r.json<{ id: string; refCode: string; status: string }>();
    expect(req.status).toBe("received");
    expect(r.json()).not.toHaveProperty("callerMobile"); // the public answer carries no personal data

    const alert = await until("reception SSE alert", async () => alerts.find((a) => a.kind === "ambulance" && a.refCode === req.refCode));
    expect(alert).toMatchObject({ sound: true, requestId: req.id });
    const duty = await until("duty phone SMS", async () => sentTo(h, "sms", dutyMobile).find((m) => m.body.includes(req.refCode)));
    expect(duty.body).toContain("Kavali bypass");
    await until("requester acknowledgement", async () => sentTo(h, "sms", pat.mobile).find((m) => m.body.includes(req.refCode)));

    // The requester sees the status only with the reference code AND the mobile used.
    expect((await pub.post("/v1/ambulance/requests/status", { refCode: req.refCode, mobile: "9876500000" })).statusCode).toBe(404);
    expect((await pub.post("/v1/ambulance/requests/status", { refCode: req.refCode, mobile: pat.mobile })).json()).toMatchObject({ status: "received" });

    const fleet = { vehicleId: (await h.db.vehicle.create({ data: { regNo: `AP39 T ${h.tag}`, type: "ALS", mock: true } })).id, driverId: (await h.db.driver.create({ data: { name: `Driver ${h.tag}`, mobile: h.uniqueMobile(), mock: true } })).id };
    expect((await reception.patch(`/v1/ambulance/requests/${req.id}`, { status: "dispatched" })).statusCode).toBe(400); // needs vehicle + driver
    const d = await reception.patch(`/v1/ambulance/requests/${req.id}`, { status: "dispatched", ...fleet });
    expect(d.statusCode, d.body).toBe(200);
    expect((await reception.patch(`/v1/ambulance/requests/${req.id}`, { status: "completed" })).statusCode).toBe(409); // must arrive first
    expect((await pub.post("/v1/ambulance/requests/status", { refCode: req.refCode, mobile: pat.mobile })).json()).toMatchObject({ status: "dispatched" });
    await until("status SMS to the requester", async () => sentTo(h, "sms", pat.mobile).find((m) => m.body.includes(req.refCode) && m.body !== sentTo(h, "sms", pat.mobile)[0]!.body));

    // The stream itself is for reception (ambulance.manage) only.
    expect((await h.app.inject({ method: "GET", url: "/v1/stream/alerts/reception.alerts?portal=portal_reception" })).statusCode).toBe(401);
    const labC = await h.login(await h.createStaff(["lab"]), "portal_lab");
    expect((await labC.get("/v1/stream/alerts/reception.alerts?portal=portal_lab")).statusCode).toBe(403);
  });

  it("flow 8: a referral pre-registers the patient at reception; the referrer sees the status only with the patient's consent", async () => {
    const r = await referrer.post("/v1/referrals", { patientName: pat.name, patientMobile: pat.mobile, departmentId: fx.departmentId, reason: "Chest pain on exertion, ECG changes" });
    expect(r.statusCode, r.body).toBe(201);
    const ref = r.json<{ id: string; refCode: string }>();
    const row = await h.db.referral.findUniqueOrThrow({ where: { id: ref.id } });
    expect(row.patientId).toBe(pat.patientId); // the existing record is reused (same mobile, same name)
    const inReception = (await reception.get("/v1/referrals?limit=50")).json<{ items: { id: string; patientId: string }[] }>().items;
    expect(inReception.find((x) => x.id === ref.id)).toMatchObject({ patientId: pat.patientId });
    await until("reception alert for the referral", async () => alerts.find((a) => a.kind === "referral" && a.referralId === ref.id));

    expect((await reception.patch(`/v1/referrals/${ref.id}`, { status: "accepted" })).json()).toMatchObject({ shared: false });
    const hidden = (await referrer.get("/v1/referrals/mine")).json<{ items: { id: string; status: string | null; shared: boolean }[] }>().items.find((x) => x.id === ref.id);
    expect(hidden).toMatchObject({ shared: false, status: null });
    expect(sentTo(h, "sms", referrerMobile)).toHaveLength(0);

    expect((await pat.c.post(`/v1/patients/${pat.patientId}/consents`, { purpose: "referral_status_sharing", textVersion: "referral_status_sharing.v1", locale: "te", channel: "portal" })).statusCode).toBe(200);
    expect((await reception.patch(`/v1/referrals/${ref.id}`, { status: "registered" })).json()).toMatchObject({ shared: true });
    expect((await referrer.get("/v1/referrals/mine")).json<{ items: { id: string; status: string | null }[] }>().items.find((x) => x.id === ref.id)).toMatchObject({ status: "registered", shared: true });
    await until("status SMS to the referrer", async () => sentTo(h, "sms", referrerMobile).find((m) => m.body.includes(ref.refCode)));
    // Another referrer's list never shows it; reception's role cannot create referrals.
    expect((await reception.post("/v1/referrals", { patientName: "X", patientMobile: pat.mobile, reason: "x" })).statusCode).toBe(403);
  });

  it("flow 9: an admin edit is live on the public site after publish without a redeploy: cache invalidated, sites told to revalidate (signed), audit logged", async () => {
    const slug = `pub-${h.tag}`;
    const id = (await admin.post("/v1/admin/catalog/departments", { slug, nameTe: "విభాగం", nameEn: `Before ${h.tag}`, summaryTe: "సారాంశం", summaryEn: "Summary", categoryKey: "medical" })).json<{ id: string }>().id;
    const calls0 = worker.revalidateCalls.length;
    expect((await admin.post(`/v1/admin/catalog/departments/${id}/publish`)).statusCode).toBe(200);
    // Let the cache consumer finish this first publish (it re-invalidates the tags) before warming the cache.
    await until("first publish processed by the cache consumer", async () => worker.revalidateCalls.length >= calls0 + 2);
    const pub = h.client("web_hospital");
    await pub.get(`/v1/public/departments/${slug}`);
    expect((await pub.get(`/v1/public/departments/${slug}`)).headers["x-cache"]).toBe("hit");
    expect((await admin.put(`/v1/admin/catalog/departments/${id}/draft`, { slug, nameTe: "విభాగం", nameEn: `After ${h.tag}`, summaryTe: "సారాంశం", summaryEn: "Summary", categoryKey: "medical" })).statusCode).toBe(200);
    expect((await admin.post(`/v1/admin/catalog/departments/${id}/publish`)).statusCode).toBe(200);
    expect((await pub.get(`/v1/public/departments/${slug}`)).json()).toMatchObject({ nameEn: `After ${h.tag}` });

    const call = await until("revalidate call", async () => worker.revalidateCalls.find((c) => c.body.includes(`"departments"`) && c.url.startsWith("http://hospital.test")));
    expect(call.url).toBe("http://hospital.test/api/revalidate");
    expect(call.signature).toBe(createHmac("sha256", h.deps.keys.revalidate).update(call.body).digest("hex"));
    expect(worker.revalidateCalls.some((c) => c.url.startsWith("http://college.test"))).toBe(true);
    expect((await h.auditRows({ entityId: id })).map((a) => a.action)).toEqual(expect.arrayContaining(["catalog.departments.publish", "catalog.departments.draft"]));
    await h.db.department.update({ where: { id }, data: { status: "archived" } });
  });

  it("flow 11: QR feedback reaches admin by department; a low score opens a complaint with a 48 h SLA and raises alerts", async () => {
    const pub = h.client("web_hospital");
    expect((await pub.post("/v1/feedback", { departmentId: fx.departmentId, rating: 5, comment: "Very kind staff", channel: "qr" })).json()).toMatchObject({ complaintRef: null });
    const low = await pub.post("/v1/feedback", { departmentId: fx.departmentId, rating: 1, comment: "Waited two hours at billing", channel: "qr" });
    expect(low.statusCode, low.body).toBe(201);
    const ref = low.json<{ complaintRef: string }>().complaintRef;
    expect(ref).toMatch(/^C[A-Z0-9]{7}$/);
    const c = await h.db.complaint.findUniqueOrThrow({ where: { refCode: ref } });
    expect(c.slaDueAt.getTime() - c.createdAt.getTime()).toBeGreaterThanOrEqual(48 * 3600_000 - 60_000);

    const from = new Date(Date.now() + 5.5 * 3600_000 - 86_400_000).toISOString().slice(0, 10);
    const report = (await admin.get(`/v1/feedback/report?from=${from}&to=${today}`)).json<{ departments: { departmentId: string; count: number; average: number; lowScores: number }[] }>();
    expect(report.departments.find((d) => d.departmentId === fx.departmentId)).toMatchObject({ count: 2, average: 3, lowScores: 1 });
    await until("low-score alert (SSE)", async () => alerts.find((a) => a.kind === "feedback.low" && a.complaintId === c.id));
    await until("low-score email to administrators", async () => sentTo(h, "email", adminUser.email).find((m) => m.body.includes(ref)));
    const list = (await admin.get("/v1/feedback/complaints?limit=50")).json<{ items: { refCode: string; overdue: boolean }[] }>().items;
    expect(list.find((x) => x.refCode === ref)).toMatchObject({ overdue: false });
    expect((await admin.patch(`/v1/feedback/complaints/${c.id}`, { status: "resolved" })).statusCode).toBe(400); // needs a resolution
    expect((await admin.patch(`/v1/feedback/complaints/${c.id}`, { status: "resolved", resolution: "Second billing counter opened at peak hours" })).statusCode).toBe(200);
  });

  it("flow 12: a college enquiry and an application land in the admissions inbox; the enquirer is acknowledged", async () => {
    const course = await admin.post("/v1/college/admin/courses", { slug: `bsc-flow-${h.tag}`, level: "nursing", nameTe: "బీఎస్సీ నర్సింగ్", nameEn: `B.Sc Nursing ${h.tag}`, durationTe: "4 సంవత్సరాలు", durationEn: "4 years", eligibilityTe: "10+2", eligibilityEn: "10+2 with Biology", published: true });
    expect(course.statusCode, course.body).toBe(201);
    const courseId = course.json<{ id: string }>().id;
    expect((await admin.put("/v1/college/admin/intakes", { courseId, academicYear: 2027, quota: "general", seats: 50, annualFeePaise: 9_000_000 })).statusCode).toBe(200);
    // Changing seats only never touches the fees.
    expect((await admin.put("/v1/college/admin/intakes", { courseId, academicYear: 2027, quota: "general", seats: 60 })).json()).toMatchObject({ seats: 60, annualFeePaise: 9_000_000 });
    const col = h.client("web_college");
    expect((await col.get("/v1/college/courses")).json<{ items: { id: string; intakes: { seats: number }[] }[] }>().items.find((x) => x.id === courseId)).toMatchObject({ intakes: [{ seats: 60 }] });

    const mobile = h.uniqueMobile();
    const e = await col.post("/v1/college/enquiries", { courseId, name: "Keerthi", mobile, message: "Hostel fee?", source: "website" });
    expect(e.statusCode, e.body).toBe(201);
    const a = await col.post("/v1/college/applications", { courseId, applicantName: "Keerthi Naidu", mobile, gender: "female", examName: "EAMCET", examRank: 1234 });
    expect(a.statusCode, a.body).toBe(201);
    const inbox = (await admin.get("/v1/college/admin/inbox?limit=50")).json<{ enquiries: { id: string }[]; applications: { id: string; status: string }[] }>();
    expect(inbox.enquiries.map((x) => x.id)).toContain(e.json<{ id: string }>().id);
    expect(inbox.applications.find((x) => x.id === a.json<{ id: string }>().id)).toMatchObject({ status: "submitted" });
    await until("enquiry acknowledgement SMS", async () => sentTo(h, "sms", mobile).find((m) => m.body.includes(e.json<{ refCode: string }>().refCode)));
    expect((await admin.patch(`/v1/college/admin/applications/${a.json<{ id: string }>().id}`, { status: "admitted" })).statusCode).toBe(409); // review first
    expect((await admin.patch(`/v1/college/admin/applications/${a.json<{ id: string }>().id}`, { status: "under_review" })).statusCode).toBe(200);
  });

  it("blood bank: public stock, donor registration and requests; staff update stock", async () => {
    expect((await admin.put("/v1/bloodbank/stock", { group: "O_NEG", units: 3 })).statusCode).toBe(200);
    const stock = (await h.client("web_hospital").get("/v1/bloodbank/stock")).json<{ items: { group: string; units: number }[] }>().items;
    expect(stock.find((x) => x.group === "O_NEG")).toMatchObject({ units: 3 });
    expect((await h.client("web_hospital").post("/v1/bloodbank/donors", { name: "Vamsi", mobile: h.uniqueMobile(), group: "O_NEG", ageYears: 30, town: "Gudur", consentContact: true })).statusCode).toBe(201);
    const br = await h.client("web_hospital").post("/v1/bloodbank/requests", { patientName: "Bhavani", group: "O_NEG", unitsNeeded: 2, ward: "ICU", contactMobile: h.uniqueMobile(), urgency: "emergency" });
    expect(br.statusCode, br.body).toBe(201);
    expect(await h.db.outboxEvent.count({ where: { type: "bloodbank.request.created", aggregateId: br.json<{ id: string }>().id } })).toBe(1);
    expect((await reception.put("/v1/bloodbank/stock", { group: "O_NEG", units: 99 })).statusCode).toBe(403);
  });

  it("flow 13: analytics derive from the same events (footfall, bookings by source, feedback, referrals, ambulance, admissions)", async () => {
    // One booking and check-in so footfall and bookings have data from this run.
    const slot = (await pat.c.get(`/v1/appointments/slots?doctorId=${fx.doctorId}&date=${today}`)).json<{ slots: { start: string; status: string }[] }>().slots.find((x) => x.status === "available")!;
    const a = (await pat.c.post("/v1/appointments", { doctorId: fx.doctorId, departmentId: fx.departmentId, slotStart: slot.start }, { "idempotency-key": `k-${h.tag}-an` })).json<{ id: string }>();
    expect((await reception.post(`/v1/appointments/${a.id}/check-in`)).statusCode).toBe(200);
    const from = new Date(Date.now() + 5.5 * 3600_000 - 86_400_000).toISOString().slice(0, 10);
    const want = ["bookings", "footfall", "feedback", "feedback_low", "referrals", "ambulance_requests", "admissions_enquiries", "admissions_applications"];
    const rows = await until("rollups for every metric", async () => {
      const r = (await admin.get(`/v1/admin/analytics?from=${from}&to=${today}`)).json<{ items: { metric: string; dimension: string; value: number | null }[] }>().items;
      return want.every((m) => r.some((x) => x.metric === m)) && r.some((x) => x.metric === "footfall" && x.dimension === fx.departmentSlug) ? r : null;
    });
    expect(rows.find((x) => x.metric === "bookings" && x.dimension === "portal")!.value).toBeGreaterThanOrEqual(1);
    expect((await reception.get(`/v1/admin/analytics?from=${from}&to=${today}`)).statusCode).toBe(403);
  });
});
