/**
 * Linkage flows 4 and 6 (BUILD_PROMPT §8), plus the M4 acceptance checks on money and reports:
 *  - Book Test store order paid online -> lab -> sample -> results -> report (encrypted at rest)
 *    -> verified -> released -> patient portal + doctor + WhatsApp "report ready";
 *    downloads only through short-lived signed links, only for authorised accounts;
 *  - the payment webhook: an invalid signature is refused; a duplicate delivery never pays twice;
 *  - counter payment -> receipt (PDF) -> WhatsApp -> analytics; a refund reverses the ledger
 *    and the order (stock goes back) and notifies.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MockProvider } from "../src/lib/payments.ts";
import { createFixtures, idem, morningTomorrow, newPatient, samplePdf, sentTo, startWorker, until, upload, type Fixtures, type PatientAccount, type RunningWorker } from "./flows.ts";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("flows-money");
let fx: Fixtures;
let worker: RunningWorker;
let today: string;
let lab: Client;
let doctor: Client;
let billing: Client;
let reception: Client;
let pharmacist: Client;
let admin: Client;
let pat: PatientAccount;
let stranger: PatientAccount;
const s: { storeOrderId?: string; labOrderId?: string; intent?: { id: string; providerRef: string; amountPaise: number }; reportId?: string; pdf?: Buffer } = {};

const mock = () => h.deps.payments as MockProvider;
const webhook = (body: Buffer, signature: string) => h.app.inject({ method: "POST", url: "/v1/payments/webhooks/mock", headers: { "content-type": "application/json", "x-razorpay-signature": signature }, payload: body });
/** The first lab collection time tomorrow that still has a place (Book Test needs one). */
const freeSlot = async () => {
  const date = new Date(Date.now() + 5.5 * 3600_000 + 86_400_000).toISOString().slice(0, 10);
  const d = (await h.client("web_hospital").get(`/v1/stores/lab/slots?date=${date}`)).json<{ slots: { start: string; free: number }[] }>();
  return d.slots.find((x) => x.free > 0)!.start;
};
const relative = (url: string) => url.replace(h.deps.config.apiPublicUrl, "");

beforeAll(async () => {
  const since = new Date();
  await h.start();
  today = morningTomorrow(h);
  fx = await createFixtures(h, today);
  worker = await startWorker(h, since);
  lab = await h.login(await h.createStaff(["lab"]), "portal_lab");
  const doc = await h.createStaff(["doctor"]);
  await h.db.user.update({ where: { id: doc.id }, data: { doctorId: fx.doctorId } });
  doctor = await h.login(doc, "portal_doctor");
  billing = await h.login(await h.createStaff(["billing"]), "portal_billing");
  reception = await h.login(await h.createStaff(["reception"]), "portal_reception");
  pharmacist = await h.login(await h.createStaff(["pharmacist"]), "portal_pharmacy");
  admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
  pat = await newPatient(h);
  stranger = await newPatient(h);
}, 120_000);

afterAll(async () => {
  await worker?.stop();
  h.checkLogs();
  await h.stop();
});

describe.sequential("flow 4: Book Test store -> lab -> encrypted report -> released", () => {
  it("a server-side cart checks out online: store order, lab order and bill wait for the gateway", async () => {
    // Anonymous cart (cookie) merges into the account's cart at sign-in.
    const anon = h.client("web_hospital");
    const added = await anon.post("/v1/stores/lab/cart/items", { labTestId: fx.testIds[0] });
    expect(added.statusCode, added.body).toBe(200);
    expect(anon.jar.has("nmh_cart")).toBe(true);
    pat.c.jar.set("nmh_cart", anon.jar.get("nmh_cart")!);
    await pat.c.post("/v1/stores/lab/cart/items", { packageId: fx.packageId });
    const cart = (await pat.c.get("/v1/stores/lab/cart")).json<{ items: unknown[]; totalPaise: number }>();
    expect(cart.items).toHaveLength(2);
    expect(cart.totalPaise).toBe(25_000 + 99_900);

    const r = await pat.c.post("/v1/stores/lab/checkout", { payMode: "online", contactName: "Test Patient", slotStart: await freeSlot() });
    expect(r.statusCode, r.body).toBe(201);
    const out = r.json<{ id: string; status: string; labOrders: { id: string; status: string }[]; intent: { id: string; providerRef: string; amountPaise: number; status: string } }>();
    expect(out).toMatchObject({ status: "awaiting_payment", labOrders: [{ status: "awaiting_payment" }], intent: { amountPaise: 124_900, status: "pending" } });
    Object.assign(s, { storeOrderId: out.id, labOrderId: out.labOrders[0]!.id, intent: out.intent });
    // No sample before payment.
    expect((await lab.post(`/v1/lab/orders/${s.labOrderId}/samples`, { sampleType: "Blood" })).statusCode).toBe(409);
    // A second checkout of the same cart is impossible (the cart was converted).
    expect((await pat.c.post("/v1/stores/lab/checkout", { payMode: "online", contactName: "Test Patient", slotStart: await freeSlot() })).statusCode).toBe(409);
  });

  it("webhook: a bad signature is refused and stored nowhere; the signed event pays once; a replay and a second capture pay nothing", async () => {
    const good = mock().simulate({ orderRef: s.intent!.providerRef, amountPaise: s.intent!.amountPaise, outcome: "captured" });
    const eventId = (JSON.parse(good.body.toString()) as { id: string }).id;

    const forged = await webhook(good.body, "0".repeat(64));
    expect(forged.statusCode).toBe(401);
    const tampered = Buffer.from(good.body.toString().replace(String(s.intent!.amountPaise), "1"));
    expect((await webhook(tampered, good.signature)).statusCode).toBe(401);
    expect(await h.db.webhookEvent.count({ where: { providerEventId: eventId } })).toBe(0);
    expect((await h.auditRows({ action: "payment.webhook.bad_signature" })).length).toBeGreaterThanOrEqual(2);

    const first = await webhook(good.body, good.signature);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ duplicate: false, result: "paid" });
    const replay = await webhook(good.body, good.signature);
    expect(replay.json()).toMatchObject({ duplicate: true });
    const again = mock().simulate({ orderRef: s.intent!.providerRef, amountPaise: s.intent!.amountPaise, outcome: "captured" });
    expect((await webhook(again.body, again.signature)).json()).toMatchObject({ duplicate: false, result: "already_paid" });

    const pays = await h.db.payment.findMany({ where: { intentId: s.intent!.id } });
    expect(pays).toHaveLength(1);
    const bill = await h.db.bill.findFirstOrThrow({ where: { storeOrderId: s.storeOrderId } });
    expect(bill).toMatchObject({ status: "paid", paidPaise: 124_900 });
    expect((await h.db.labOrder.findUniqueOrThrow({ where: { id: s.labOrderId } })).status).toBe("scheduled");
    expect((await pat.c.get(`/v1/stores/orders/${s.storeOrderId}`)).json()).toMatchObject({ status: "confirmed" });
    const receipt = await h.db.receipt.findFirstOrThrow({ where: { paymentId: pays[0]!.id } });
    await until("receipt on WhatsApp", async () => sentTo(h, "whatsapp", pat.mobile).find((m) => m.body.includes(String(receipt.receiptNo))));
  });

  it("sample -> results (encrypted) -> report PDF encrypted at rest -> verify -> release -> patient, doctor and WhatsApp", async () => {
    const sample = await lab.post(`/v1/lab/orders/${s.labOrderId}/samples`, { sampleType: "Blood" });
    expect(sample.statusCode, sample.body).toBe(201);
    const order = (await lab.get(`/v1/lab/orders/${s.labOrderId}`)).json<{ status: string; items: { id: string }[] }>();
    expect(order.status).toBe("sample_collected");
    const res = await lab.post(`/v1/lab/orders/${s.labOrderId}/results`, { items: order.items.map((i) => ({ labOrderItemId: i.id, values: [{ name: "Haemoglobin", value: "13.2", unit: "g/dL", refRange: "12-15", flag: "normal" }] })) });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ status: "result_entered" });
    const stored = await h.db.labResult.findFirstOrThrow({ where: { item: { labOrderId: s.labOrderId } } });
    expect(stored.valuesEnc).not.toContain("Haemoglobin");

    s.pdf = samplePdf(`Lab report ${h.tag}: Haemoglobin 13.2 g/dL`);
    const fileId = await upload(h, lab, "lab_report", "application/pdf", s.pdf);
    const att = await lab.post(`/v1/lab/orders/${s.labOrderId}/report`, { fileId });
    expect(att.statusCode, att.body).toBe(201);
    s.reportId = att.json<{ id: string }>().id;
    // At rest: the object in storage is ciphertext (NMHE1 header), not the PDF.
    const f = await h.db.fileObject.findUniqueOrThrow({ where: { id: fileId } });
    expect(f.encrypted).toBe(true);
    const raw = await h.deps.storage.readAll(f.bucket, f.key, 10_000_000);
    expect(raw.subarray(0, 5).toString()).toBe("NMHE1");
    expect(raw.includes(Buffer.from("Haemoglobin"))).toBe(false);
    expect(raw.includes(Buffer.from("%PDF"))).toBe(false);

    // Not released yet: the patient cannot get a link.
    expect((await pat.c.get(`/v1/lab/reports/${s.reportId}/download`)).statusCode).toBe(404);
    expect((await lab.post(`/v1/lab/reports/${s.reportId}/release`)).statusCode).toBe(409); // must be verified first
    expect((await lab.post(`/v1/lab/reports/${s.reportId}/verify`)).statusCode).toBe(200);
    // A corrected version is attached after v1 was verified: v1 can no longer be released.
    const v1 = s.reportId!;
    s.pdf = samplePdf(`Lab report v2 ${h.tag}: Haemoglobin 13.4 g/dL`);
    const v2 = (await lab.post(`/v1/lab/orders/${s.labOrderId}/report`, { fileId: await upload(h, lab, "lab_report", "application/pdf", s.pdf) })).json<{ id: string; version: number }>();
    expect(v2.version).toBe(2);
    expect((await lab.post(`/v1/lab/reports/${v1}/release`)).statusCode).toBe(409);
    expect((await lab.post(`/v1/lab/reports/${v1}/verify`)).statusCode).toBe(409);
    s.reportId = v2.id;
    expect((await lab.post(`/v1/lab/reports/${s.reportId}/verify`)).statusCode).toBe(200);
    expect((await lab.post(`/v1/lab/reports/${s.reportId}/release`)).statusCode).toBe(200);

    const mine = (await pat.c.get(`/v1/my/lab-orders/${s.labOrderId}`)).json<{ status: string; items: { values: unknown[] }[]; reports: { id: string }[] }>();
    expect(mine.status).toBe("released");
    expect(mine.items[0]!.values).toEqual([expect.objectContaining({ name: "Haemoglobin", value: "13.2" })]);
    expect(mine.reports.map((r) => r.id)).toContain(s.reportId);
    await until("report-ready WhatsApp", async () => sentTo(h, "whatsapp", pat.mobile).find((m) => /report/.test(m.body) && /ready/.test(m.body)));
    expect((await pat.c.get(`/v1/stores/orders/${s.storeOrderId}`)).json()).toMatchObject({ status: "completed" });
  });

  it("downloads: short-lived signed links, only for the patient (after release) and clinical staff; tampered, foreign or expired links fail", async () => {
    const link = (await pat.c.get(`/v1/lab/reports/${s.reportId}/download`)).json<{ url: string; expiresAt: string }>();
    h.secret(new URL(link.url).searchParams.get("sig")!); // the log check fails if the signature is ever logged
    expect(new Date(link.expiresAt).getTime() - h.deps.now().getTime()).toBeLessThanOrEqual(5 * 60_000 + 1000);
    const got = await h.app.inject({ method: "GET", url: relative(link.url) });
    expect(got.statusCode).toBe(200);
    expect(got.headers["content-type"]).toBe("application/pdf");
    expect(got.headers["cache-control"]).toBe("no-store");
    expect(Buffer.from(got.rawPayload).equals(s.pdf!)).toBe(true);

    // The doctor (labreport.read) may open it too.
    const docLink = (await doctor.get(`/v1/lab/reports/${s.reportId}/download`)).json<{ url: string }>();
    expect((await h.app.inject({ method: "GET", url: relative(docLink.url) })).statusCode).toBe(200);
    // Another patient: no link, no existence oracle.
    expect((await stranger.c.get(`/v1/lab/reports/${s.reportId}/download`)).statusCode).toBe(404);
    // Billing (no labreport.read) cannot either.
    expect((await billing.get(`/v1/lab/reports/${s.reportId}/download`)).statusCode).toBe(404);
    // A link is bound to its account, file and expiry: any change breaks it.
    const u = new URL(link.url);
    const swap = (k: string, v: string) => {
      const x = new URL(u);
      x.searchParams.set(k, v);
      return `${x.pathname}${x.search}`;
    };
    expect((await h.app.inject({ method: "GET", url: swap("sig", "f".repeat(64)) })).statusCode).toBe(404);
    expect((await h.app.inject({ method: "GET", url: swap("u", "someone-else") })).statusCode).toBe(404);
    expect((await h.app.inject({ method: "GET", url: swap("exp", String(Number(u.searchParams.get("exp")) + 3600)) })).statusCode).toBe(404);
    h.clock.offsetMs += 6 * 60_000;
    try {
      expect((await h.app.inject({ method: "GET", url: relative(link.url) })).statusCode).toBe(404);
    } finally {
      h.clock.offsetMs -= 6 * 60_000;
    }
    // Direct storage URLs are never handed out for encrypted files.
    const generic = (await lab.get(`/v1/files/${(await h.db.labReport.findUniqueOrThrow({ where: { id: s.reportId } })).fileId}/download`)).json<{ url: string }>();
    expect(generic.url).toContain("/v1/files/");
    expect((await h.auditRows({ action: "file.download", entityId: (await h.db.labReport.findUniqueOrThrow({ where: { id: s.reportId } })).fileId })).length).toBeGreaterThanOrEqual(2);
  });
});

describe.sequential("flow 6: payments -> ledger -> receipt -> analytics; refunds reverse and notify", () => {
  it("a counter payment is idempotent, numbered, sent on WhatsApp, and its receipt PDF is only for the owner and staff", async () => {
    const v = (await reception.post("/v1/visits/walk-in", { patientId: pat.patientId, departmentId: fx.departmentId, doctorId: fx.doctorId })).json<{ id: string }>();
    const bill = (await billing.get(`/v1/billing/bills?patientId=${pat.patientId}&status=open`)).json<{ items: { id: string; visitId: string; duePaise: number }[] }>().items.find((b) => b.visitId === v.id)!;
    expect(bill.duePaise).toBe(50_000);
    const key = idem();
    const p1 = await reception.post(`/v1/billing/bills/${bill.id}/payments`, { method: "cash", amountPaise: 50_000, counter: `c${h.tag}` }, key);
    expect(p1.statusCode, p1.body).toBe(201);
    const p2 = await reception.post(`/v1/billing/bills/${bill.id}/payments`, { method: "cash", amountPaise: 50_000, counter: `c${h.tag}` }, key);
    expect(p2.headers["idempotent-replay"]).toBe("true");
    expect(p2.json<{ receiptNo: number }>().receiptNo).toBe(p1.json<{ receiptNo: number }>().receiptNo);
    expect(await h.db.payment.count({ where: { billId: bill.id } })).toBe(1);
    expect((await reception.post(`/v1/billing/bills/${bill.id}/payments`, { method: "cash", amountPaise: 1, counter: "main" }, idem())).statusCode).toBe(400); // nothing due
    const receiptNo = p1.json<{ receiptNo: number }>().receiptNo;
    await until("receipt WhatsApp", async () => sentTo(h, "whatsapp", pat.mobile).find((m) => m.body.includes(String(receiptNo))));
    const pdf = await pat.c.get(`/v1/billing/receipts/${receiptNo}/pdf`);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
    expect((await stranger.c.get(`/v1/billing/receipts/${receiptNo}/pdf`)).statusCode).toBe(404);
    // Cash close: expected is what this counter took today.
    const close = await billing.post("/v1/billing/cash-close", { date: new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10), counter: `c${h.tag}`, countedPaise: 49_000 });
    expect(close.statusCode, close.body).toBe(201);
    expect(close.json()).toMatchObject({ expectedPaise: 50_000, variancePaise: -1_000 });
    const csv = await billing.get(`/v1/billing/export?from=${new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)}&to=${today}`);
    expect(csv.statusCode).toBe(200);
    expect(csv.body.split("\n")[0]).toBe("type,date_ist,bill_no,receipt_no,method,counter,amount_paise,status");
    expect(csv.body).toContain(`c${h.tag}`);
  });

  it("the pharmacy store is behind ENABLE_ONLINE_PHARMACY; a paid, collected store order refunded in full reverses money, order and stock, and notifies", async () => {
    h.track.flags.add("ENABLE_ONLINE_PHARMACY");
    await admin.put("/v1/admin/flags/ENABLE_ONLINE_PHARMACY", { enabled: false });
    // Flag off = "Reserve for pick-up" (ASSUMPTIONS #23): the cart works, online sale is refused, counter pay works.
    expect((await pat.c.post("/v1/stores/pharmacy/cart/items", { medicineId: fx.medicineId, qty: 1 })).statusCode).toBe(200);
    const online = await pat.c.post("/v1/stores/pharmacy/checkout", { payMode: "online" });
    expect(online.statusCode, online.body).toBe(409);
    const reserved = await pat.c.post("/v1/stores/pharmacy/checkout", { payMode: "counter" });
    expect(reserved.statusCode, reserved.body).toBe(201);
    const res = reserved.json<{ intent: unknown; bills: { id: string }[]; pharmacyOrders: { status: string }[] }>();
    expect(res.intent).toBeNull();
    expect(res.pharmacyOrders[0]!.status).toBe("rx_verified");
    expect((await pat.c.post("/v1/payments/intents", { billId: res.bills[0]!.id })).statusCode).toBe(409); // no online payment either
    expect((await admin.put("/v1/admin/flags/ENABLE_ONLINE_PHARMACY", { enabled: true })).statusCode).toBe(200);

    await pat.c.post("/v1/stores/pharmacy/cart/items", { medicineId: fx.medicineId, qty: 3 });
    const co = (await pat.c.post("/v1/stores/pharmacy/checkout", { payMode: "online" })).json<{ id: string; pharmacyOrders: { id: string }[]; intent: { id: string; providerRef: string; amountPaise: number } }>();
    expect(co.intent.amountPaise).toBe(3 * 3_000); // MRP includes GST
    const paid = await pat.c.post(`/v1/payments/mock/${co.intent.id}/complete`, { outcome: "captured" });
    expect(paid.json()).toMatchObject({ result: "paid" });
    const orderId = co.pharmacyOrders[0]!.id;
    expect((await pharmacist.post(`/v1/pharmacy/orders/${orderId}/ready`)).statusCode).toBe(200);
    const code = (await pat.c.get(`/v1/my/pharmacy-orders/${orderId}`)).json<{ pickupCode: string }>().pickupCode;
    const before = await h.db.stockBatch.aggregate({ where: { medicineId: fx.medicineId }, _sum: { qty: true } });
    expect((await pharmacist.post(`/v1/pharmacy/orders/${orderId}/collect`, { pickupCode: code })).statusCode).toBe(200);
    const mid = await h.db.stockBatch.aggregate({ where: { medicineId: fx.medicineId }, _sum: { qty: true } });
    expect(mid._sum.qty).toBe(before._sum.qty! - 3);

    const payment = await h.db.payment.findFirstOrThrow({ where: { intentId: co.intent.id } });
    const tooMuch = await billing.post(`/v1/billing/payments/${payment.id}/refunds`, { amountPaise: payment.amountPaise + 1, reason: "test" }, idem());
    expect(tooMuch.statusCode).toBe(400);
    const r = await billing.post(`/v1/billing/payments/${payment.id}/refunds`, { amountPaise: payment.amountPaise, reason: "Patient returned the medicines" }, idem());
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toMatchObject({ status: "succeeded", bill: { status: "refunded", refundedPaise: payment.amountPaise } });
    expect((await h.db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe("refunded");
    const after = await h.db.stockBatch.aggregate({ where: { medicineId: fx.medicineId }, _sum: { qty: true } });
    expect(after._sum.qty).toBe(before._sum.qty);
    expect(await h.db.stockMovement.count({ where: { refId: orderId, type: "return" } })).toBeGreaterThanOrEqual(1);
    expect((await h.db.storeOrder.findUniqueOrThrow({ where: { id: co.id } })).status).toBe("cancelled");
    // Nothing is left to refund.
    expect((await billing.post(`/v1/billing/payments/${payment.id}/refunds`, { amountPaise: 1, reason: "again" }, idem())).statusCode).toBe(400);
    await until("refund WhatsApp", async () => sentTo(h, "whatsapp", pat.mobile).find((m) => /refunded/.test(m.body)));
    // The CSV export shows the refund as a plain negative number (not quoted as text).
    const csv = (await billing.get(`/v1/billing/export?from=${new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)}&to=${today}`)).body;
    expect(csv).toMatch(new RegExp(`^refund,.*,-${payment.amountPaise},succeeded$`, "m"));
  });

  it("Rx medicines bought online: verified first, paid after, and never prepared or handed over unpaid; a rejected Rx cannot be paid", async () => {
    const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
    const order = async () => {
      const rxFileId = await upload(h, pat.c, "prescription", "image/png", PNG);
      await pat.c.post("/v1/stores/pharmacy/cart/items", { medicineId: fx.rxMedicineId, qty: 2 });
      const co = await pat.c.post("/v1/stores/pharmacy/checkout", { payMode: "online", rxFileId });
      expect(co.statusCode, co.body).toBe(201);
      return co.json<{ id: string; status: string; intent: unknown; pharmacyOrders: { id: string; status: string }[]; bills: { id: string }[] }>();
    };
    const a = await order();
    expect(a).toMatchObject({ status: "awaiting_payment", intent: null, pharmacyOrders: [{ status: "rx_pending" }] });
    const billId = a.bills[0]!.id;
    const poId = a.pharmacyOrders[0]!.id;
    expect((await pat.c.post("/v1/payments/intents", { billId })).statusCode).toBe(409); // not before verification
    expect((await pharmacist.post(`/v1/pharmacy/orders/${poId}/ready`)).statusCode).toBe(409);
    expect((await pharmacist.post(`/v1/pharmacy/orders/${poId}/verify-rx`, { approve: true })).json()).toMatchObject({ status: "awaiting_payment" });
    expect((await pharmacist.post(`/v1/pharmacy/orders/${poId}/ready`)).statusCode).toBe(409); // not paid
    const intent = (await pat.c.post("/v1/payments/intents", { billId })).json<{ id: string; providerRef: string; amountPaise: number }>();
    expect(intent.amountPaise).toBe(2 * 3_000);
    // Major 8: a failed attempt, then a successful retry on the same gateway order, is recorded.
    const failed = mock().simulate({ orderRef: intent.providerRef, amountPaise: intent.amountPaise, outcome: "failed" });
    expect((await webhook(failed.body, failed.signature)).json()).toMatchObject({ result: "attempt_failed" });
    const ok2 = mock().simulate({ orderRef: intent.providerRef, amountPaise: intent.amountPaise, outcome: "captured" });
    expect((await webhook(ok2.body, ok2.signature)).json()).toMatchObject({ result: "paid" });
    expect((await h.db.pharmacyOrder.findUniqueOrThrow({ where: { id: poId } })).status).toBe("paid");
    expect((await pharmacist.post(`/v1/pharmacy/orders/${poId}/ready`)).statusCode).toBe(200);

    const b = await order();
    const bPo = b.pharmacyOrders[0]!.id;
    expect((await pharmacist.post(`/v1/pharmacy/orders/${bPo}/verify-rx`, { approve: false, rejectReason: "Prescription is not legible" })).json()).toMatchObject({ status: "rx_rejected" });
    expect((await pat.c.post("/v1/payments/intents", { billId: b.bills[0]!.id })).statusCode).toBe(409);
  });

  it("a gateway capture that would overpay (bill settled at the counter meanwhile) is never lost: it is kept as unapplied for a refund", async () => {
    const v = (await reception.post("/v1/visits/walk-in", { patientId: pat.patientId, departmentId: fx.departmentId, doctorId: fx.doctorId })).json<{ id: string }>();
    const bill = (await billing.get(`/v1/billing/bills?patientId=${pat.patientId}&status=open`)).json<{ items: { id: string; visitId: string }[] }>().items.find((x) => x.visitId === v.id)!;
    const intent = (await pat.c.post("/v1/payments/intents", { billId: bill.id })).json<{ id: string; providerRef: string; amountPaise: number }>();
    expect((await reception.post(`/v1/billing/bills/${bill.id}/payments`, { method: "cash", amountPaise: 50_000 }, idem())).statusCode).toBe(201);
    expect((await h.db.paymentIntent.findUniqueOrThrow({ where: { id: intent.id } })).status).toBe("cancelled"); // nothing due any more
    const late = mock().simulate({ orderRef: intent.providerRef, amountPaise: intent.amountPaise, outcome: "captured" });
    const r = await webhook(late.body, late.signature);
    expect(r.statusCode).toBe(200); // the gateway is not told to retry forever
    expect(r.json()).toMatchObject({ result: "unapplied" });
    const dl = await h.db.deadLetter.findFirstOrThrow({ where: { consumer: "payments.unapplied", eventId: (JSON.parse(late.body.toString()) as { id: string }).id } });
    h.track.deadLetters.add(dl.id);
    expect(dl.payload).toMatchObject({ intentId: intent.id, amountPaise: 50_000, duePaise: 0 });
    expect(await h.db.payment.count({ where: { billId: bill.id } })).toBe(1);
    expect((await h.db.webhookEvent.findFirstOrThrow({ where: { providerEventId: dl.eventId! } })).error).toMatch(/refund needed/);
  });

  it("online refunds are recorded as pending before the gateway is called; only a succeeded refund moves the ledger and reverses orders", async () => {
    const paidOrder = async () => {
      await pat.c.post("/v1/stores/lab/cart/items", { labTestId: fx.testIds[0] });
      const co = (await pat.c.post("/v1/stores/lab/checkout", { payMode: "online", contactName: "Test Patient", slotStart: await freeSlot() })).json<{ id: string; intent: { id: string; providerRef: string; amountPaise: number }; bills: { id: string }[] }>();
      const cap = mock().simulate({ orderRef: co.intent.providerRef, amountPaise: co.intent.amountPaise, outcome: "captured" });
      expect((await webhook(cap.body, cap.signature)).json()).toMatchObject({ result: "paid" });
      return { ...co, payment: await h.db.payment.findFirstOrThrow({ where: { intentId: co.intent.id } }) };
    };
    const state = async (o: { id: string; bills: { id: string }[]; payment: { id: string } }) => ({
      bill: await h.db.bill.findUniqueOrThrow({ where: { id: o.bills[0]!.id }, select: { status: true, refundedPaise: true } }),
      payment: (await h.db.payment.findUniqueOrThrow({ where: { id: o.payment.id } })).status,
      order: (await h.db.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status,
    });
    const refund = (o: { payment: { id: string; amountPaise: number } }) => billing.post(`/v1/billing/payments/${o.payment.id}/refunds`, { amountPaise: o.payment.amountPaise, reason: "test" }, idem());
    try {
      const o = await paidOrder();
      const paid = await state(o);
      expect(paid).toMatchObject({ bill: { status: "paid", refundedPaise: 0 }, payment: "succeeded", order: "confirmed" });

      // Declined: 409, the refund row is failed, nothing else changed.
      mock().refundOutcome = "declined";
      expect((await refund(o)).statusCode).toBe(409);
      expect(await h.db.refund.findMany({ where: { paymentId: o.payment.id }, select: { status: true } })).toEqual([{ status: "failed" }]);
      expect(await state(o)).toEqual(paid);

      // Pending at the gateway: recorded, counted against the payment, but no ledger change and no reversal.
      mock().refundOutcome = "pending";
      const p1 = await refund(o);
      expect(p1.statusCode, p1.body).toBe(201);
      expect(p1.json()).toMatchObject({ status: "pending" });
      const r1 = await h.db.refund.findUniqueOrThrow({ where: { id: p1.json<{ id: string }>().id } });
      expect(r1.providerRef).toMatch(/^rfnd_mock_/);
      expect(await state(o)).toEqual(paid);
      expect((await refund(o)).statusCode).toBe(400); // a second full refund would exceed the payment
      // The gateway then reports it failed: still nothing changed, and the amount is refundable again.
      const f = mock().simulateRefund({ refundRef: r1.providerRef!, refundId: r1.id, outcome: "failed" });
      expect((await webhook(f.body, f.signature)).json()).toMatchObject({ result: "refund_failed" });
      expect(await state(o)).toEqual(paid);

      // Ambiguous gateway error: stays pending; settled later by the webhook (found by notes.refund_id).
      mock().refundOutcome = "error";
      const p2 = await refund(o);
      expect(p2.json()).toMatchObject({ status: "pending" });
      const r2 = await h.db.refund.findUniqueOrThrow({ where: { id: p2.json<{ id: string }>().id } });
      expect(r2.providerRef).toBeNull();
      expect(await state(o)).toEqual(paid);
      const ok = mock().simulateRefund({ refundRef: mock().refunds.get(r2.id)!, refundId: r2.id, outcome: "processed" });
      expect((await webhook(ok.body, ok.signature)).json()).toMatchObject({ result: "refund_succeeded" });
      expect(await state(o)).toEqual({ bill: { status: "refunded", refundedPaise: o.payment.amountPaise }, payment: "refunded", order: "cancelled" });
      expect((await h.db.refund.findUniqueOrThrow({ where: { id: r2.id } })).providerRef).toBe(mock().refunds.get(r2.id));
      // A second delivery of the outcome (new event id) changes nothing.
      const again = mock().simulateRefund({ refundRef: mock().refunds.get(r2.id)!, refundId: r2.id, outcome: "processed" });
      expect((await webhook(again.body, again.signature)).json()).toMatchObject({ result: "refund_already_settled" });
      expect(await h.db.outboxEvent.count({ where: { type: "payment.refunded", aggregateId: r2.id } })).toBe(1);
    } finally {
      mock().refundOutcome = "succeeded";
    }
  });

  it("flow 13 (money): analytics rollups come from the same events (revenue, refunds, lab revenue, store orders)", async () => {
    const from = new Date(Date.now() + 5.5 * 3600_000 - 86_400_000).toISOString().slice(0, 10);
    const rows = await until("revenue rollups", async () => {
      const r = (await admin.get(`/v1/admin/analytics?from=${from}&to=${today}`)).json<{ items: { metric: string; dimension: string; valuePaise: number | null; value: number | null }[] }>().items;
      return r.some((x) => x.metric === "refunds") && r.some((x) => x.metric === "lab_revenue") ? r : null;
    });
    expect(rows.find((x) => x.metric === "revenue" && x.dimension === "")!.valuePaise).toBeGreaterThanOrEqual(124_900 + 50_000);
    expect(rows.find((x) => x.metric === "store_orders" && x.dimension === "lab")!.value).toBeGreaterThanOrEqual(1);
    expect(await h.db.processedEvent.count({ where: { consumer: "analytics", eventId: { in: (await h.db.outboxEvent.findMany({ where: { type: "payment.succeeded", createdAt: { gte: h.started } }, select: { id: true } })).map((e) => e.id) } } })).toBeGreaterThanOrEqual(3);
  });
});

describe("Book Test contact details", () => {
  it("needs a full name (letters and spaces, 2-60), takes an optional email, and stores both with the verified mobile", async () => {
    const p = await newPatient(h);
    expect((await p.c.post("/v1/stores/lab/cart/items", { labTestId: fx.testIds[0] })).statusCode).toBe(200);
    const slotStart = await freeSlot();
    const co = (body: Record<string, unknown>) => p.c.post("/v1/stores/lab/checkout", { payMode: "counter", slotStart, ...body });
    // No name, a too-short name, digits in the name, a bad email: all refused, the cart stays.
    for (const bad of [{}, { contactName: "A" }, { contactName: "Ravi 2" }, { contactName: "x".repeat(61) }, { contactName: "Ravi Kumar", contactEmail: "ravi@" }]) {
      const r = await co(bad);
      expect(r.statusCode, `${JSON.stringify(bad)}: ${r.body}`).toBe(400);
    }
    // No email: accepted (Telugu letters and vowel signs are letters).
    const ok = await co({ contactName: "  రవి కుమార్ " });
    expect(ok.statusCode, ok.body).toBe(201);
    expect(ok.json()).toMatchObject({ contactName: "రవి కుమార్", contactEmail: null, contactMobile: p.mobile });
    // Name and email: both kept (email lower-cased).
    await p.c.post("/v1/stores/lab/cart/items", { labTestId: fx.testIds[0] });
    const ok2 = await co({ contactName: "Ravi Kumar", contactEmail: "Ravi.K@Example.com" });
    expect(ok2.statusCode, ok2.body).toBe(201);
    const so = await h.db.storeOrder.findUniqueOrThrow({ where: { id: ok2.json<{ id: string }>().id } });
    expect(so).toMatchObject({ contactName: "Ravi Kumar", contactEmail: "ravi.k@example.com", contactMobile: p.mobile });
  });
});
