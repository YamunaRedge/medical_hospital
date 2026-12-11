import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, istDateOf, istDayStartUtc, istWeekday } from "../src/domain/slots.ts";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("appointments");
let reception: Client;
let deptId = "";
let docId = "";
let soloDocId = "";
const testNow = new Date("2032-04-02T08:00:00+05:30");
let baseClockOffset = 0;
let date = "";
let holidayId: string | undefined;
const leaveIds = new Set<string>();
const at = (hhmm: string, d = date) => {
  const [hh, mm] = hhmm.split(":").map(Number) as [number, number];
  return new Date(istDayStartUtc(d).getTime() + (hh * 60 + mm) * 60_000).toISOString();
};
const key = () => `k-${randomBytes(8).toString("hex")}`;
/** Moves the clock and refreshes the given sessions (access cookies live 15 minutes, like in a real browser). */
async function setClock(ms: number, ...clients: Client[]) {
  h.clock.offsetMs = ms;
  for (const c of clients) expect((await c.post("/v1/auth/refresh")).statusCode).toBe(200);
}

async function patientClient(): Promise<{ c: Client; mobile: string }> {
  const mobile = h.uniqueMobile();
  const c = h.client("portal_patient");
  const code = await h.otpFor(c, mobile);
  expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(200);
  return { c, mobile };
}
const book = (c: Client, body: Record<string, unknown>, k = key()) => c.post("/v1/appointments", { departmentId: deptId, doctorId: docId, ...body }, { "idempotency-key": k });
const newPatient = (name: string) => ({ newPatient: { name, gender: "female", dob: "1990-05-01" } });

beforeAll(async () => {
  await h.start();
  baseClockOffset = testNow.getTime() - Date.now();
  h.clock.offsetMs = baseClockOffset;
  const t = h.tag;
  date = addDays(istDateOf(testNow), 3);
  const weekday = istWeekday(date);
  const dep = await h.db.department.create({ data: { slug: `adep-${t}`, nameEn: "Appointments Dept", nameTe: "విభాగం", summaryEn: "x", summaryTe: "x", categoryKey: "medical", status: "published", publishedAt: new Date(), mock: true } });
  deptId = dep.id;
  const mk = async (slug: string, end: number) => {
    const d = await h.db.doctor.create({ data: { slug, nameEn: `Dr ${slug}`, nameTe: "డా", qualificationsEn: "MBBS", qualificationsTe: "ఎంబీబీఎస్", status: "published", publishedAt: new Date(), mock: true } });
    await h.db.doctorDepartment.create({ data: { doctorId: d.id, departmentId: deptId, isPrimary: true } });
    await h.db.doctorSchedule.create({ data: { doctorId: d.id, departmentId: deptId, weekday, startMinute: 9 * 60, endMinute: end, room: "OPD-7", floorTe: "1", floorEn: "1", slotMinutes: 10, maxTokens: 40, mock: true } });
    return d.id;
  };
  docId = await mk(`adoc-${t}`, 12 * 60); // 18 slots 09:00-12:00
  soloDocId = await mk(`asolo-${t}`, 9 * 60 + 10); // exactly one slot: 09:00
  reception = await h.login(await h.createStaff(["reception"]), "portal_reception");
}, 60_000);

afterAll(async () => {
  h.checkLogs();
  if (holidayId) await h.db.holiday.deleteMany({ where: { id: holidayId } });
  if (leaveIds.size) await h.db.doctorLeave.deleteMany({ where: { id: { in: [...leaveIds] } } });
  // Appointments are clinical rows and remain cancelled in nmh_test by design.
  await h.db.appointment.updateMany({ where: { departmentId: deptId, status: "booked" }, data: { status: "cancelled", activeSlot: null, cancelledAt: new Date(), cancelReason: "test run finished" } });
  await h.stop();
});
describe("slots", () => {
  it("lists the day's slots with IST times; holiday and leave close the day", async () => {
    const r = await h.client("web_hospital").get(`/v1/appointments/slots?doctorId=${docId}&date=${date}`);
    expect(r.statusCode).toBe(200);
    const day = r.json<{ slots: { start: string; status: string }[]; closedReason: string | null }>();
    expect(day.closedReason).toBeNull();
    expect(day.slots).toHaveLength(18);
    expect(day.slots[0]!.start).toBe(at("09:00"));
    const holidayDate = addDays("2035-01-01", Number.parseInt(h.tag, 16) % 30_000);
    const holiday = await h.db.holiday.create({ data: { date: new Date(`${holidayDate}T00:00:00Z`), nameEn: `Holiday ${h.tag}`, nameTe: "సెలవు", emergencyOnly: true, mock: true } });
    holidayId = holiday.id;
    expect((await h.client("web_hospital").get(`/v1/appointments/slots?doctorId=${docId}&date=${holidayDate}`)).json()).toMatchObject({ closedReason: "holiday", slots: [] });
    const leaveDate = addDays(date, 14);
    const leave = await h.db.doctorLeave.create({ data: { doctorId: docId, startsAt: istDayStartUtc(leaveDate), endsAt: istDayStartUtc(addDays(leaveDate, 1)), mock: true } });
    leaveIds.add(leave.id);
    expect((await h.client("web_hospital").get(`/v1/appointments/slots?doctorId=${docId}&date=${leaveDate}`)).json()).toMatchObject({ closedReason: "leave", slots: [] });
  });
});

describe("booking", () => {
  it("first booking registers the patient (linked to the account); the slot then shows booked; owner-only by reference", async () => {
    const { c } = await patientClient();
    const r = await book(c, { slotStart: at("09:00"), ...newPatient(`Sita ${h.tag}`) });
    expect(r.statusCode, r.body).toBe(201);
    const a = r.json<{ referenceCode: string; patientId: string; source: string; status: string }>();
    expect(a).toMatchObject({ status: "booked", source: "portal" });
    expect(a.referenceCode).toMatch(/^A[A-Z0-9]{7}$/);
    const me = (await c.get("/v1/auth/me")).json<{ patientId: string }>();
    expect(me.patientId).toBe(a.patientId);
    const day = (await h.client("web_hospital").get(`/v1/appointments/slots?doctorId=${docId}&date=${date}`)).json<{ slots: { start: string; status: string }[] }>();
    expect(day.slots.find((s) => s.start === at("09:00"))!.status).toBe("booked");
    expect((await c.get(`/v1/appointments/ref/${a.referenceCode}`)).statusCode).toBe(200);
    const other = (await patientClient()).c;
    expect((await other.get(`/v1/appointments/ref/${a.referenceCode}`)).statusCode).toBe(404); // IDOR
    expect((await reception.get(`/v1/appointments/ref/${a.referenceCode}`)).statusCode).toBe(200);
    expect(await h.db.outboxEvent.count({ where: { type: "appointment.created", aggregateId: (await c.get(`/v1/appointments/ref/${a.referenceCode}`)).json<{ id: string }>().id } })).toBe(1);
  });

  it("two simultaneous bookings of the last slot: exactly one succeeds", async () => {
    const [p1, p2] = await Promise.all([patientClient(), patientClient()]);
    const body = (n: string) => ({ doctorId: soloDocId, slotStart: at("09:00"), ...newPatient(`Race ${n} ${h.tag}`) });
    const results = await Promise.all([p1.c.post("/v1/appointments", { departmentId: deptId, ...body("a") }, { "idempotency-key": key() }), p2.c.post("/v1/appointments", { departmentId: deptId, ...body("b") }, { "idempotency-key": key() })]);
    const codes = results.map((r) => r.statusCode).sort();
    expect(codes).toEqual([201, 409]);
    expect(results.find((r) => r.statusCode === 409)!.json()).toMatchObject({ code: "slot_unavailable" });
    expect(await h.db.appointment.count({ where: { doctorId: soloDocId, activeSlot: true } })).toBe(1);
  });

  it("eight simultaneous bookings of one slot (reception, different patients): exactly one succeeds", async () => {
    const slot = at("11:50");
    const patients = await Promise.all(Array.from({ length: 8 }, (_, i) => reception.post("/v1/patients", { name: `Burst ${i} ${h.tag}`, mobile: h.uniqueMobile() })));
    const results = await Promise.all(patients.map((p) => book(reception, { slotStart: slot, patientId: p.json<{ id: string }>().id })));
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
    expect(results.filter((r) => r.statusCode === 409)).toHaveLength(7);
    expect(await h.db.appointment.count({ where: { doctorId: docId, slotStart: new Date(slot), activeSlot: true } })).toBe(1);
  });

  it("Idempotency-Key: a retry returns the same booking; the same key with another body is refused", async () => {
    const { c } = await patientClient();
    const k = key();
    const body = { slotStart: at("09:10"), ...newPatient(`Idem ${h.tag}`) };
    const a = await book(c, body, k);
    const b = await book(c, body, k);
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(201);
    expect(b.headers["idempotent-replay"]).toBe("true");
    expect(b.json<{ id: string }>().id).toBe(a.json<{ id: string }>().id);
    expect((await book(c, { ...body, slotStart: at("09:20") }, k)).json()).toMatchObject({ code: "idempotency_conflict" });
    expect((await c.post("/v1/appointments", { departmentId: deptId, doctorId: docId, slotStart: at("09:30") })).statusCode).toBe(400); // key required
  });

  it("at most 3 upcoming bookings per patient", async () => {
    const { c } = await patientClient();
    expect((await book(c, { slotStart: at("10:00"), ...newPatient(`Max ${h.tag}`) })).statusCode).toBe(201);
    expect((await book(c, { slotStart: at("10:10") })).statusCode).toBe(201);
    expect((await book(c, { slotStart: at("10:20") })).statusCode).toBe(201);
    const fourth = await book(c, { slotStart: at("10:30") });
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json<{ message: string }>().message).toMatch(/At most 3/);
  });

  it("cutoff: inside 30 minutes a patient cannot book online; reception can (walk-in)", async () => {
    const { c } = await patientClient();
    const slot = at("10:40");
    await setClock(new Date(slot).getTime() - 20 * 60_000 - Date.now(), c, reception); // now = 20 min before the slot
    try {
      const r = await book(c, { slotStart: slot, ...newPatient(`Late ${h.tag}`) });
      expect(r.statusCode).toBe(409);
      expect(r.json()).toMatchObject({ code: "slot_unavailable", details: { status: "cutoff" } });
      const p = (await reception.post("/v1/patients", { name: `Walkin ${h.tag}`, mobile: h.uniqueMobile() })).json<{ id: string }>();
      expect((await book(reception, { slotStart: slot, patientId: p.id })).statusCode).toBe(201);
    } finally {
      h.clock.offsetMs = baseClockOffset;
    }
  });

  it("a doctor who does not consult in the department, or a slot that does not exist, is refused", async () => {
    const { c } = await patientClient();
    const other = await h.db.department.create({ data: { slug: `adep2-${h.tag}`, nameEn: "Other", nameTe: "ఇతర", summaryEn: "x", summaryTe: "x", categoryKey: "medical", status: "published", publishedAt: new Date(), mock: true } });
    expect((await c.post("/v1/appointments", { departmentId: other.id, doctorId: docId, slotStart: at("11:00"), ...newPatient(`Wrong ${h.tag}`) }, { "idempotency-key": key() })).statusCode).toBe(400);
    expect((await book(c, { slotStart: at("09:05"), ...newPatient(`Odd ${h.tag}`) })).json()).toMatchObject({ code: "slot_unavailable" });
    await h.db.department.delete({ where: { id: other.id } });
  });
});

describe("reschedule, cancel, waitlist, check-in, leave", () => {
  it("cancel frees the slot and offers it to the waitlist; the online window is enforced for patients", async () => {
    const { c } = await patientClient();
    const a = (await book(c, { slotStart: at("11:00"), ...newPatient(`Cancel ${h.tag}`) })).json<{ id: string; patientId: string }>();
    const waiter = await patientClient();
    const wpat = (await waiter.c.post("/v1/patients", { name: `Waiter ${h.tag}`, mobile: waiter.mobile })).json<{ id: string }>();
    const w = await waiter.c.post("/v1/appointments/waitlist", { departmentId: deptId, doctorId: docId, preferredDate: date, patientId: wpat.id });
    expect(w.statusCode).toBe(201);
    // inside the 120-minute cancel window the patient is told to call
    await setClock(new Date(at("11:00")).getTime() - 60 * 60_000 - Date.now(), c);
    try {
      expect((await c.post(`/v1/appointments/${a.id}/cancel`, {})).statusCode).toBe(409);
    } finally {
      h.clock.offsetMs = baseClockOffset;
    }
    const r = await c.post(`/v1/appointments/${a.id}/cancel`, { reason: "travel" });
    expect(r.json()).toMatchObject({ status: "cancelled" });
    expect((await h.db.waitlist.findUniqueOrThrow({ where: { id: w.json<{ id: string }>().id } })).status).toBe("offered");
    const day = (await h.client("web_hospital").get(`/v1/appointments/slots?doctorId=${docId}&date=${date}`)).json<{ slots: { start: string; status: string }[] }>();
    expect(day.slots.find((s) => s.start === at("11:00"))!.status).toBe("available");
  });

  it("reschedule moves the booking to a new slot (old one cancelled, linked)", async () => {
    const { c } = await patientClient();
    const a = (await book(c, { slotStart: at("11:10"), ...newPatient(`Move ${h.tag}`) })).json<{ id: string }>();
    const r = await c.post(`/v1/appointments/${a.id}/reschedule`, { slotStart: at("11:20") });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ slotStart: at("11:20"), status: "booked" });
    const old = await h.db.appointment.findUniqueOrThrow({ where: { id: a.id } });
    expect(old).toMatchObject({ status: "cancelled", cancelReason: "rescheduled" });
    expect(await h.db.appointment.count({ where: { rescheduledFromId: a.id } })).toBe(1);
  });

  it("check-in on the day issues a queue token; bulk no-show only for past slots", async () => {
    const p = (await reception.post("/v1/patients", { name: `Checkin ${h.tag}`, mobile: h.uniqueMobile() })).json<{ id: string }>();
    const a = (await book(reception, { slotStart: at("11:30"), patientId: p.id })).json<{ id: string }>();
    expect((await reception.post(`/v1/appointments/${a.id}/check-in`)).statusCode).toBe(409); // not the day yet
    await setClock(new Date(at("08:30")).getTime() - Date.now(), reception);
    try {
      const r = await reception.post(`/v1/appointments/${a.id}/check-in`);
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json<{ status: string; queueTokenNumber: number }>()).toMatchObject({ status: "checked_in" });
      expect(r.json<{ queueTokenNumber: number }>().queueTokenNumber).toBeGreaterThan(0);
      const p2 = (await reception.post("/v1/patients", { name: `NoShow ${h.tag}`, mobile: h.uniqueMobile() })).json<{ id: string }>();
      const b = (await book(reception, { slotStart: at("11:40"), patientId: p2.id })).json<{ id: string }>();
      const bulk = (await reception.post("/v1/appointments/bulk-status", { ids: [b.id], status: "no_show" })).json<{ updated: number; skipped: { reason: string }[] }>();
      expect(bulk.updated).toBe(0);
      expect(bulk.skipped[0]!.reason).toMatch(/not happened yet/);
    } finally {
      h.clock.offsetMs = baseClockOffset;
    }
    const list = (await reception.get(`/v1/appointments?date=${date}&doctorId=${docId}&limit=100`)).json<{ items: { id: string }[] }>();
    expect(list.items.map((i) => i.id)).toContain(a.id);
  });

  it("leave created after booking flags the affected appointments", async () => {
    const p = (await reception.post("/v1/patients", { name: `Leave ${h.tag}`, mobile: h.uniqueMobile() })).json<{ id: string }>();
    const a = (await book(reception, { slotStart: at("10:50"), patientId: p.id })).json<{ id: string; referenceCode: string }>();
    const admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
    const leave = await admin.post("/v1/admin/catalog/leaves", { doctorId: docId, startsAt: at("10:45"), endsAt: at("11:05") });
    expect(leave.statusCode).toBe(201);
    leaveIds.add(leave.json<{ id: string }>().id);
    expect((await reception.get(`/v1/appointments/ref/${a.referenceCode}`)).json()).toMatchObject({ leaveFlagged: true });
  });

  it("a doctor (appointment.read, no appointment.cancel) can look but cannot cancel or reschedule (403, audited)", async () => {
    const p = (await reception.post("/v1/patients", { name: `DocTry ${h.tag}`, mobile: h.uniqueMobile() })).json<{ id: string }>();
    const made = await book(reception, { slotStart: at("09:40"), patientId: p.id });
    expect(made.statusCode, made.body).toBe(201);
    const a = made.json<{ id: string; referenceCode: string }>();
    const doctor = await h.login(await h.createStaff(["doctor"]), "portal_doctor");
    expect((await doctor.get(`/v1/appointments/ref/${a.referenceCode}`)).statusCode).toBe(200);
    expect((await doctor.post(`/v1/appointments/${a.id}/cancel`, {})).statusCode).toBe(403);
    expect((await doctor.post(`/v1/appointments/${a.id}/reschedule`, { slotStart: at("09:50") })).statusCode).toBe(403);
    expect((await h.db.appointment.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("booked");
    expect((await h.auditRows({ action: "rbac.denied", entityId: a.id })).length).toBe(2);
    // reception (appointment.cancel) can
    expect((await reception.post(`/v1/appointments/${a.id}/cancel`, {})).json()).toMatchObject({ status: "cancelled" });
  });

  it("staff without appointment.read cannot list appointments", async () => {
    const lab = await h.login(await h.createStaff(["lab"]), "portal_lab");
    expect((await lab.get(`/v1/appointments?date=${date}`)).statusCode).toBe(403);
  });
});
