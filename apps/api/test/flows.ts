/**
 * Shared fixtures for the linkage-flow tests (BUILD_PROMPT §8): a tagged MOCK catalog (a
 * department, a doctor with a full-week timetable, tests, a package, medicines with batches),
 * the real worker runtime (outbox relay + notify/analytics/cache/sse consumers + notifications
 * worker) running in-process, and helpers for patients, uploads and waiting on async effects.
 *
 * The clock is moved to 08:00 IST of the next day, so every flow has a full OPD day ahead of it
 * regardless of when the suite runs.
 */
import { randomBytes } from "node:crypto";
import { expect } from "vitest";
import { AdapterRegistry } from "@nmh/notify";
import { bullConnection, streamNames } from "../src/jobs/queues.ts";
import { startWorkerRuntime, type WorkerRuntime } from "../src/worker-runtime.ts";
import type { Client, Harness } from "./harness.ts";

export async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, timeoutMs = 20_000): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Sets the harness clock to 08:00 IST tomorrow and returns that IST date. */
export function morningTomorrow(h: Harness): string {
  const date = new Date(Date.now() + 5.5 * 3600_000 + 86_400_000).toISOString().slice(0, 10);
  h.clock.offsetMs = new Date(`${date}T08:00:00+05:30`).getTime() - Date.now();
  return date;
}
export const istAt = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);
export const addDaysIso = (date: string, n: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

export interface Fixtures {
  tag: string;
  departmentId: string;
  departmentSlug: string;
  doctorId: string;
  otherDoctorId: string;
  testIds: string[];
  packageId: string;
  medicineId: string;
  substituteId: string;
  rxMedicineId: string;
  batchIds: string[];
  nearExpiryBatchId: string;
}

/** Tagged MOCK catalog rows (left in the test database, like the other suites' fixtures). */
export async function createFixtures(h: Harness, today: string): Promise<Fixtures> {
  const t = h.tag;
  const now = new Date();
  const db = h.db;
  const dep = await db.department.create({ data: { slug: `flow-${t}`, nameEn: `Flow Dept ${t}`, nameTe: "విభాగం", summaryEn: "x", summaryTe: "x", categoryKey: "medical", status: "published", publishedAt: now, mock: true } });
  const mkDoc = async (n: string) => {
    const d = await db.doctor.create({ data: { slug: `flowdoc-${n}-${t}`, nameEn: `Dr Flow ${n} ${t}`, nameTe: "డా. ఫ్లో", qualificationsEn: "MBBS", qualificationsTe: "ఎంబీబీఎస్", consultationFeePaise: 50_000, status: "published", publishedAt: now, mock: true } });
    await db.doctorDepartment.create({ data: { doctorId: d.id, departmentId: dep.id, isPrimary: true } });
    for (let w = 0; w < 7; w++) await db.doctorSchedule.create({ data: { doctorId: d.id, departmentId: dep.id, weekday: w, startMinute: 6 * 60, endMinute: 22 * 60, room: "OPD-F", floorEn: "1", floorTe: "1", slotMinutes: 15, maxTokens: 64, mock: true } });
    return d.id;
  };
  const doctorId = await mkDoc("a");
  const otherDoctorId = await mkDoc("b");
  const cat = await db.labCategory.create({ data: { slug: `flowcat-${t}`, nameEn: "Flow lab", nameTe: "ల్యాబ్", mock: true } });
  const testIds: string[] = [];
  for (const [i, price] of [[1, 25_000], [2, 40_000]] as const) {
    const lt = await db.labTest.create({ data: { code: `FLOW${t.toUpperCase()}${i}`, slug: `flowtest-${i}-${t}`, categoryId: cat.id, nameEn: `Flow test ${i} ${t}`, nameTe: "పరీక్ష", sampleTypeEn: "Blood", sampleTypeTe: "రక్తం", turnaroundHours: 6, pricePaise: price, status: "published", publishedAt: now, mock: true } });
    testIds.push(lt.id);
  }
  const pkg = await db.package.create({ data: { slug: `flowpkg-${t}`, nameEn: `Flow package ${t}`, nameTe: "ప్యాకేజీ", purposeKey: "general_health", summaryEn: "x", summaryTe: "x", pricePaise: 99_900, mrpPaise: 120_000, status: "published", publishedAt: now, mock: true, items: { create: [{ labTestId: testIds[0]!, groupEn: "Blood", groupTe: "రక్తం" }] } } });
  const mkMed = async (n: string, rx: boolean, reorder: number) =>
    (await db.medicine.create({ data: { sku: `FLOW-${t.toUpperCase()}-${n}`, slug: `flowmed-${n}-${t}`, genericName: `Flowmol ${t}`, brandName: `Flowcure ${n} ${t}`, brandNameTe: "ఫ్లోక్యూర్", strength: "500 mg", form: "tablet", rxRequired: rx, hsnCode: "30049099", gstRateBp: 1200, mrpPaise: 3_000, reorderLevel: reorder, status: "published", publishedAt: now, mock: true } })).id;
  const medicineId = await mkMed("a", false, 15);
  const substituteId = await mkMed("b", false, 5);
  const rxMedicineId = await mkMed("c", true, 5);
  await db.substitution.create({ data: { medicineId, substituteMedicineId: substituteId, mock: true } });
  const exp = (days: number) => new Date(`${addDaysIso(today, days)}T00:00:00Z`);
  const batchIds: string[] = [];
  // medicine a: an early batch (sold first, FEFO) and a later one; together 18, near the reorder level 15
  for (const [no, days, qty] of [["E1", 90, 6], ["L1", 400, 12]] as const) batchIds.push((await db.stockBatch.create({ data: { medicineId, batchNo: `${no}${t}`, expiryDate: exp(days), qty, costPaise: 2_000, mrpPaise: 3_000, mock: true } })).id);
  const nearExpiryBatchId = (await db.stockBatch.create({ data: { medicineId: substituteId, batchNo: `NX${t}`, expiryDate: exp(20), qty: 50, costPaise: 2_000, mrpPaise: 3_000, mock: true } })).id;
  await db.stockBatch.create({ data: { medicineId: rxMedicineId, batchNo: `RX${t}`, expiryDate: exp(300), qty: 40, costPaise: 2_000, mrpPaise: 3_000, mock: true } });
  return { tag: t, departmentId: dep.id, departmentSlug: dep.slug, doctorId, otherDoctorId, testIds, packageId: pkg.id, medicineId, substituteId, rxMedicineId, batchIds, nearExpiryBatchId };
}

export interface RunningWorker extends WorkerRuntime {
  revalidateCalls: { url: string; body: string; signature: string | null }[];
}

/** The real worker runtime, in-process, relaying only events created during this run. */
export async function startWorker(h: Harness, since: Date): Promise<RunningWorker> {
  const bull = bullConnection(h.env.REDIS_URL);
  const revalidateCalls: RunningWorker["revalidateCalls"] = [];
  const log = { info: () => undefined, warn: () => undefined, error: (o: object, m: string) => console.warn(m, JSON.stringify(o)) };
  const rt = await startWorkerRuntime({
    db: h.jobsDb,
    redis: h.redis,
    bull,
    names: streamNames(h.prefix),
    adapters: new AdapterRegistry(h.memory),
    jobs: h.deps.jobs,
    log,
    instance: `flows-${h.tag}`,
    relayIntervalMs: 100,
    consumer: { blockMs: 200, claimIdleMs: 2_000, maxDeliveries: 3 },
    sweepEveryMs: 60_000,
    createdAfter: since,
    prefix: h.prefix,
    sites: ["http://hospital.test", "http://college.test"],
    revalidateKey: h.deps.keys.revalidate,
    fetchImpl: (async (url: URL | string, init?: RequestInit) => {
      revalidateCalls.push({ url: String(url), body: String(init?.body ?? ""), signature: (init?.headers as Record<string, string> | undefined)?.["x-nmh-signature"] ?? null });
      return new Response("{}", { status: 200 });
    }) as typeof fetch,
    periodicEveryMs: 0,
  });
  const stopRuntime = rt.stop.bind(rt);
  return Object.assign(rt, {
    revalidateCalls,
    stop: async () => {
      await stopRuntime();
      bull.disconnect();
    },
  });
}

export interface PatientAccount {
  c: Client;
  mobile: string;
  patientId: string;
  name: string;
}

/** A patient account (OTP sign-in) with its own registered Patient record. */
export async function newPatient(h: Harness, name = `Flow Patient ${randomBytes(2).toString("hex")}`): Promise<PatientAccount> {
  const mobile = h.uniqueMobile();
  const c = h.client("portal_patient");
  const code = await h.otpFor(c, mobile);
  expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(200);
  const p = await c.post("/v1/patients", { name, mobile, gender: "female", ageYears: 41, preferredLocale: "en" });
  expect(p.statusCode, p.body).toBe(201);
  // The consent the hospital collects at registration: WhatsApp messages about my care.
  expect((await c.post(`/v1/patients/${p.json<{ id: string }>().id}/consents`, { purpose: "communication_whatsapp", textVersion: "communication_whatsapp.v1", locale: "en", channel: "portal" })).statusCode).toBe(200);
  return { c, mobile, patientId: p.json<{ id: string }>().id, name };
}

/** Uploads bytes the way a browser does (presigned POST to MinIO) and completes the upload. */
export async function upload(h: Harness, c: Client, purpose: string, mime: string, bytes: Buffer): Promise<string> {
  const start = await c.post("/v1/files/uploads", { purpose, mime, sizeBytes: bytes.length, filename: `flow-${h.tag}.pdf` });
  expect(start.statusCode, start.body).toBe(201);
  const t = start.json<{ fileId: string; url: string; fields: Record<string, string> }>();
  h.track.files.add(t.fileId);
  const form = new FormData();
  for (const [k, v] of Object.entries(t.fields)) form.append(k, v);
  form.append("file", new Blob([bytes], { type: mime }), "upload.bin");
  const storage = await fetch(t.url, { method: "POST", body: form });
  expect(storage.status).toBeLessThan(300);
  const done = await c.post(`/v1/files/${t.fileId}/complete`);
  expect(done.statusCode, done.body).toBe(200);
  return t.fileId;
}

/** A small, valid PDF (the sniffer checks the %PDF magic). */
export const samplePdf = (text: string) => Buffer.from(`%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% ${text}\ntrailer << /Root 1 0 R >>\n%%EOF\n`, "latin1");

export const idem = () => ({ "idempotency-key": `k-${randomBytes(8).toString("hex")}` });

/** Messages the in-memory channel adapters "sent" to an address. */
export const sentTo = (h: Harness, channel: "whatsapp" | "sms" | "email", to: string) => h.memory[channel].sent.filter((m) => m.to === to);
