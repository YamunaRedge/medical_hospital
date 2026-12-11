/**
 * Linkage flows 1, 2, 3, 5 and 10 (BUILD_PROMPT §8) end to end through the API, with real
 * events: the outbox relay, the notify / analytics / cache / sse consumers and the
 * notifications worker all run in-process against the real Postgres, Redis and MinIO.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanNearExpiry } from "../src/services/pharmacy.ts";
import { addDaysIso, createFixtures, idem, istAt, newPatient, sentTo, startWorker, until, type Fixtures, type PatientAccount, type RunningWorker } from "./flows.ts";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("flows-care");
let fx: Fixtures;
let worker: RunningWorker;
let today: string;
let reception: Client;
let doctor: Client;
let otherDoctor: Client;
let pharmacist: Client;
let billing: Client;
let admin: Client;
let pat: PatientAccount;
const state: { appointmentId?: string; ref?: string; visitId?: string; billId?: string; labOrderId?: string; pharmacyOrderId?: string; leaveId?: string } = {};

beforeAll(async () => {
  const since = new Date();
  await h.start();
  today = "2032-04-05";
  h.clock.offsetMs = istAt(today, "08:00").getTime() - Date.now();
  fx = await createFixtures(h, today);
  worker = await startWorker(h, since);
  reception = await h.login(await h.createStaff(["reception"]), "portal_reception");
  const doc = await h.createStaff(["doctor"]);
  await h.db.user.update({ where: { id: doc.id }, data: { doctorId: fx.doctorId } });
  doctor = await h.login(doc, "portal_doctor");
  const doc2 = await h.createStaff(["doctor"]);
  await h.db.user.update({ where: { id: doc2.id }, data: { doctorId: fx.otherDoctorId } });
  otherDoctor = await h.login(doc2, "portal_doctor");
  pharmacist = await h.login(await h.createStaff(["pharmacist"]), "portal_pharmacy");
  billing = await h.login(await h.createStaff(["billing"]), "portal_billing");
  admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
  pat = await newPatient(h);
}, 120_000);

afterAll(async () => {
  await worker?.stop();
  if (state.leaveId) await h.db.doctorLeave.deleteMany({ where: { id: state.leaveId } });
  h.checkLogs();
  await h.stop();
});

describe.sequential("linkage flows: care", () => {
  it("flow 1: an online booking appears in reception's and the doctor's lists at once, and the patient gets a WhatsApp confirmation", async () => {
    const slots = await pat.c.get(`/v1/appointments/slots?doctorId=${fx.doctorId}&date=${today}`);
    expect(slots.statusCode).toBe(200);
    const slot = slots.json<{ slots: { start: string; status: string }[] }>().slots.find((s) => s.status === "available" && new Date(s.start) >= istAt(today, "10:00"))!;
    const r = await pat.c.post("/v1/appointments", { doctorId: fx.doctorId, departmentId: fx.departmentId, slotStart: slot.start }, idem());
    expect(r.statusCode, r.body).toBe(201);
    const a = r.json<{ id: string; referenceCode: string; source: string }>();
    expect(a.source).toBe("portal");
    Object.assign(state, { appointmentId: a.id, ref: a.referenceCode });

    const inReception = (await reception.get(`/v1/appointments?doctorId=${fx.doctorId}&limit=50`)).json<{ items: { id: string }[] }>().items;
    expect(inReception.map((x) => x.id)).toContain(a.id);
    const inDoctorList = (await doctor.get(`/v1/appointments?doctorId=${fx.doctorId}&date=${today}&limit=50`)).json<{ items: { id: string }[] }>().items;
    expect(inDoctorList.map((x) => x.id)).toContain(a.id);

    const msg = await until("WhatsApp confirmation", async () => sentTo(h, "whatsapp", pat.mobile).find((m) => m.body.includes(a.referenceCode)));
    expect(msg.body).toMatch(/confirmed/);

    // Reception books for a walk-in caller too (source reception).
    const other = await newPatient(h);
    const slot2 = (await reception.get(`/v1/appointments/slots?doctorId=${fx.doctorId}&date=${today}`)).json<{ slots: { start: string; status: string }[] }>().slots.filter((s) => s.status === "available" && new Date(s.start) >= istAt(today, "11:00"))[0]!;
    const rb = await reception.post("/v1/appointments", { doctorId: fx.doctorId, departmentId: fx.departmentId, slotStart: slot2.start, patientId: other.patientId }, idem());
    expect(rb.statusCode, rb.body).toBe(201);
    expect(rb.json()).toMatchObject({ source: "reception" });
  });

  it("flow 2: check-in opens the visit with a queue token; the public queue and the doctor's view show it; billing gets the consultation line", async () => {
    const r = await reception.post(`/v1/appointments/${state.appointmentId}/check-in`);
    expect(r.statusCode, r.body).toBe(200);
    const token = r.json<{ queueTokenNumber: number }>().queueTokenNumber;
    expect(token).toBeGreaterThan(0);

    const q = (await h.client("web_hospital").get(`/v1/queue/${fx.departmentId}/status`)).json<{ waiting: number }>();
    expect(q.waiting).toBeGreaterThanOrEqual(1);
    const visits = (await doctor.get(`/v1/visits?date=${today}&limit=20`)).json<{ items: { id: string; appointmentId: string; tokenNumber: number; status: string }[] }>().items;
    const v = visits.find((x) => x.appointmentId === state.appointmentId)!;
    expect(v).toMatchObject({ tokenNumber: token, status: "open" });
    state.visitId = v.id;

    const bills = (await billing.get(`/v1/billing/bills?patientId=${pat.patientId}`)).json<{ items: { id: string; visitId: string; lines: { type: string; amountPaise: number }[]; totalPaise: number }[] }>().items;
    const bill = bills.find((b) => b.visitId === v.id)!;
    expect(bill.lines).toEqual([expect.objectContaining({ type: "consultation", amountPaise: 50_000 })]);
    expect(bill.totalPaise).toBe(50_000);
    state.billId = bill.id;
    expect(await h.db.outboxEvent.count({ where: { type: "visit.started", aggregateId: v.id } })).toBe(1);
  });

  it("flow 3: the doctor completes the visit with tests and medicines: lab queue, pharmacy queue, bill lines and the patient portal all update", async () => {
    // Notes are encrypted at rest; reading them back is audit-logged.
    const secret = `Patient reports chest pain since 2 days ${h.tag}`;
    expect((await doctor.post(`/v1/visits/${state.visitId}/notes`, { body: secret })).statusCode).toBe(201);
    const row = await h.db.consultationNote.findFirstOrThrow({ where: { visitId: state.visitId } });
    expect(row.bodyEnc).not.toContain("chest");
    expect(row.bodyEnc.startsWith("v1.")).toBe(true);
    // Another doctor cannot open this visit (not assigned to them).
    expect((await otherDoctor.get(`/v1/visits/${state.visitId}`)).statusCode).toBe(404);

    const r = await doctor.post(`/v1/visits/${state.visitId}/complete`, {
      labTestIds: [fx.testIds[1]],
      packageIds: [fx.packageId],
      prescription: [
        { medicineId: fx.medicineId, dose: "1 tablet", frequency: "1-0-1", durationDays: 2, quantity: 4, instructionsEn: "After food", instructionsTe: "భోజనం తర్వాత" },
        { freeText: "Steam inhalation", dose: "-", frequency: "twice a day", durationDays: 3, quantity: 1 },
      ],
      followUpDate: addDaysIso(today, 7),
    });
    expect(r.statusCode, r.body).toBe(200);
    const done = r.json<{ status: string; notes: { body: string }[]; labOrderId: string; pharmacyOrderId: string; followUps: unknown[] }>();
    expect(done.status).toBe("completed");
    expect(done.notes[0]!.body).toBe(secret);
    expect(done.followUps).toHaveLength(1);
    Object.assign(state, { labOrderId: done.labOrderId, pharmacyOrderId: done.pharmacyOrderId });
    expect((await h.auditRows({ action: "visit.note.read", entityId: state.visitId })).length).toBeGreaterThan(0);

    const lab = (await h.login(await h.createStaff(["lab"]), "portal_lab")).get(`/v1/lab/orders?patientId=${pat.patientId}`);
    const labItems = (await lab).json<{ items: { id: string; source: string; items: unknown[] }[] }>().items;
    expect(labItems.find((o) => o.id === done.labOrderId)).toMatchObject({ source: "doctor", items: [expect.anything(), expect.anything()] });
    const pharm = (await pharmacist.get("/v1/pharmacy/orders?status=rx_pending&limit=50")).json<{ items: { id: string }[] }>().items;
    expect(pharm.map((o) => o.id)).toContain(done.pharmacyOrderId);

    const bill = (await billing.get(`/v1/billing/bills/${state.billId}`)).json<{ lines: { type: string }[]; totalPaise: number }>();
    expect(bill.lines.map((l) => l.type).sort()).toEqual(["consultation", "package", "test"]);
    expect(bill.totalPaise).toBe(50_000 + 40_000 + 99_900);

    const myLab = (await pat.c.get("/v1/my/lab-orders")).json<{ items: { id: string; status: string }[] }>().items;
    expect(myLab.map((o) => o.id)).toContain(done.labOrderId);
    const myVisits = (await pat.c.get("/v1/my/visits")).json<{ items: { id: string; status: string }[] }>().items;
    expect(myVisits.find((v) => v.id === state.visitId)).toMatchObject({ status: "completed" });
    expect((await h.db.appointment.findUniqueOrThrow({ where: { id: state.appointmentId } })).status).toBe("completed");
    for (const type of ["visit.completed", "order.lab.created", "order.pharmacy.created"]) expect(await h.db.outboxEvent.count({ where: { type, createdAt: { gte: h.started } } })).toBeGreaterThanOrEqual(1);
  });

  it("flow 5: Rx verified -> ready -> pick-up code on WhatsApp -> collected: FEFO sale movements, low-stock alert, billing records the sale", async () => {
    const id = state.pharmacyOrderId!;
    expect((await pharmacist.post(`/v1/pharmacy/orders/${id}/verify-rx`, { approve: true })).json()).toMatchObject({ status: "rx_verified" });
    const ready = await pharmacist.post(`/v1/pharmacy/orders/${id}/ready`);
    expect(ready.statusCode, ready.body).toBe(200);
    expect(ready.json()).toMatchObject({ status: "ready", pickupCode: null }); // staff never see the code
    const mine = (await pat.c.get(`/v1/my/pharmacy-orders/${id}`)).json<{ pickupCode: string }>();
    expect(mine.pickupCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const msg = await until("pick-up code on WhatsApp", async () => sentTo(h, "whatsapp", pat.mobile).find((m) => m.body.includes(mine.pickupCode)));
    expect(msg.body).toMatch(/pharmacy counter/);

    expect((await pharmacist.post(`/v1/pharmacy/orders/${id}/collect`, { pickupCode: mine.pickupCode === "AAAAAA" ? "BBBBBB" : "AAAAAA" })).statusCode).toBe(400);
    const before = await h.db.stockBatch.findMany({ where: { id: { in: fx.batchIds } }, orderBy: { expiryDate: "asc" } });
    const c = await pharmacist.post(`/v1/pharmacy/orders/${id}/collect`, { pickupCode: mine.pickupCode });
    expect(c.statusCode, c.body).toBe(200);
    expect(c.json()).toMatchObject({ status: "collected" });
    const after = await h.db.stockBatch.findMany({ where: { id: { in: fx.batchIds } }, orderBy: { expiryDate: "asc" } });
    expect(after[0]!.qty).toBe(before[0]!.qty - 4); // earliest expiry first
    expect(after[1]!.qty).toBe(before[1]!.qty);
    const sales = await h.db.stockMovement.findMany({ where: { refType: "PharmacyOrder", refId: id } });
    expect(sales).toEqual([expect.objectContaining({ type: "sale", qtyDelta: -4, batchId: before[0]!.id })]);
    // 18 - 4 = 14 <= reorder level 15: stock.low is raised and reaches the low-stock report.
    expect(await h.db.outboxEvent.count({ where: { type: "stock.low", aggregateId: fx.medicineId } })).toBeGreaterThanOrEqual(1);
    const low = (await pharmacist.get("/v1/pharmacy/reports/low-stock")).json<{ items: { id: string; onHand: number }[] }>().items;
    expect(low.find((m) => m.id === fx.medicineId)).toMatchObject({ onHand: 14 });
    const bill = (await billing.get(`/v1/billing/bills/${state.billId}`)).json<{ lines: { type: string; qty: number; unitPricePaise: number; amountPaise: number; gstPaise: number }[] }>();
    // MRP 30.00 includes 12% GST: 4 x 30.00 = 120.00, of which GST 4 x 3.21
    expect(bill.lines.find((l) => l.type === "medicine")).toMatchObject({ qty: 4, unitPricePaise: 2_679, gstPaise: 1_284, amountPaise: 12_000 });
  });

  it("stock: near-expiry fires once per batch; stock never goes negative (API, allocation and database)", async () => {
    expect(await scanNearExpiry(h.db, h.deps.now())).toBeGreaterThanOrEqual(1);
    await scanNearExpiry(h.db, h.deps.now());
    expect(await h.db.outboxEvent.count({ where: { type: "stock.near_expiry", aggregateId: fx.nearExpiryBatchId } })).toBe(1);
    const near = (await pharmacist.get("/v1/pharmacy/reports/near-expiry?days=60")).json<{ items: { batchId: string }[] }>().items;
    expect(near.map((b) => b.batchId)).toContain(fx.nearExpiryBatchId);

    const adj = await pharmacist.post("/v1/pharmacy/stock/adjust", { batchId: fx.batchIds[0], qtyDelta: -9_999, reason: "count correction" });
    expect(adj.statusCode).toBe(400);
    await expect(h.db.stockBatch.update({ where: { id: fx.batchIds[0] }, data: { qty: -1 } })).rejects.toThrow();
    // An order for more than is on hand cannot be made ready (no partial, no negative).
    const v = (await reception.post("/v1/visits/walk-in", { patientId: pat.patientId, departmentId: fx.departmentId, doctorId: fx.doctorId })).json<{ id: string }>();
    const big = (await doctor.post(`/v1/visits/${v.id}/complete`, { prescription: [{ medicineId: fx.medicineId, dose: "1", frequency: "1-1-1", durationDays: 30, quantity: 90 }] })).json<{ pharmacyOrderId: string }>();
    await pharmacist.post(`/v1/pharmacy/orders/${big.pharmacyOrderId}/verify-rx`, { approve: true });
    const r = await pharmacist.post(`/v1/pharmacy/orders/${big.pharmacyOrderId}/ready`);
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ details: { items: [expect.objectContaining({ wanted: 90, onHand: 14 })] } });
    // A received batch is in the ledger.
    const rec = await pharmacist.post("/v1/pharmacy/stock/receive", { medicineId: fx.medicineId, batchNo: `R${h.tag}`, expiryDate: addDaysIso(today, 500), qty: 100, costPaise: 2_000, mrpPaise: 3_000 });
    expect(rec.statusCode, rec.body).toBe(201);
    const ledger = (await pharmacist.get(`/v1/pharmacy/medicines/${fx.medicineId}/ledger`)).json<{ items: { type: string; qtyDelta: number }[] }>().items;
    expect(ledger[0]).toMatchObject({ type: "receive", qtyDelta: 100 });
  });

  it("flow 10: doctor leave -> availability closes, bookings are flagged and the patients are asked to reschedule", async () => {
    const day = addDaysIso(today, 2);
    const slot = (await pat.c.get(`/v1/appointments/slots?doctorId=${fx.doctorId}&date=${day}`)).json<{ slots: { start: string; status: string }[] }>().slots.find((s) => s.status === "available")!;
    const a = (await pat.c.post("/v1/appointments", { doctorId: fx.doctorId, departmentId: fx.departmentId, slotStart: slot.start }, idem())).json<{ id: string; referenceCode: string }>();
    const leave = await admin.post("/v1/admin/catalog/leaves", { doctorId: fx.doctorId, startsAt: istAt(day, "00:00").toISOString(), endsAt: istAt(addDaysIso(day, 1), "00:00").toISOString(), reasonEn: "Conference", reasonTe: "సదస్సు" });
    expect(leave.statusCode, leave.body).toBe(201);
    state.leaveId = leave.json<{ id: string }>().id;
    expect((await pat.c.get(`/v1/appointments/ref/${a.referenceCode}`)).json()).toMatchObject({ leaveFlagged: true });
    expect((await h.client("web_hospital").get(`/v1/appointments/slots?doctorId=${fx.doctorId}&date=${day}`)).json()).toMatchObject({ closedReason: "leave" });
    const msg = await until("reschedule message", async () => sentTo(h, "whatsapp", pat.mobile).find((m) => m.body.includes(a.referenceCode) && /not available/.test(m.body)));
    expect(msg).toBeTruthy();
  });
});
