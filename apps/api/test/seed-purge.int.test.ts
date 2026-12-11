/**
 * The MOCK seed and the MOCK purge, against a FRESH database (nmh_test_seed, created, migrated
 * and dropped by this file), so the counts are exact and nothing else is in the way:
 *  - the seed produces the volumes of BUILD_PROMPT §9 (counted in the database);
 *  - the purge removes MOCK rows only: every real row survives, and a MOCK row that a real
 *    record references is kept (reported), never cascaded away;
 *  - outside the test database the app and jobs logins cannot insert MOCK rows (DB guard).
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@nmh/db";
import { purgeMock } from "@nmh/db/purge";
import { DEFAULT_DEMO_PASSWORD, seed, VOLUMES, type SeedCounts } from "@nmh/db/seed";
import { syncRbac } from "../src/services/bootstrap.ts";

const NAME = "nmh_test_seed";
const withDb = (url: string) => {
  const u = new URL(url);
  u.pathname = `/${NAME}`;
  return u.toString();
};
const OWNER = withDb(process.env.MIGRATION_DATABASE_URL!);
const APP = withDb(process.env.DATABASE_URL!);
const JOBS = withDb(process.env.JOBS_DATABASE_URL!);
const admin = new PrismaClient({ datasourceUrl: process.env.MIGRATION_DATABASE_URL });
let owner: PrismaClient;
let counts: SeedCounts;

const MOCK_TABLES = ["Department", "Doctor", "Service", "Package", "LabTest", "Medicine", "StockBatch", "Faq", "Camp", "Job", "GalleryItem", "Patient", "Appointment", "Visit", "Bill", "Payment", "LabOrder", "PharmacyOrder", "Testimonial", "Scheme", "Insurer", "User", "Course"] as const;
const countMock = async (db: PrismaClient, table: string, mock: boolean) => Number((await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${table}" WHERE mock = $1`, mock))[0]!.n);

beforeAll(async () => {
  await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`);
  await admin.$executeRawUnsafe(`CREATE DATABASE "${NAME}"`);
  for (const login of ["nmh_app", "nmh_jobs"]) await admin.$executeRawUnsafe(`GRANT CONNECT ON DATABASE "${NAME}" TO ${login}`);
  const dbPkg = fileURLToPath(new URL("../../../packages/db/", import.meta.url));
  const cli = createRequire(`${dbPkg}package.json`).resolve("prisma/build/index.js");
  const m = spawnSync(process.execPath, [cli, "migrate", "deploy"], { cwd: dbPkg, env: { ...process.env, DATABASE_URL: OWNER }, encoding: "utf8" });
  if (m.status !== 0) throw new Error(`migrate failed: ${m.stdout}${m.stderr}`);
  owner = new PrismaClient({ datasourceUrl: OWNER });
  await syncRbac(owner);
  counts = await seed(
    { ownerUrl: OWNER, jobsUrl: JOBS, cipher: { keyId: process.env.FIELD_ENCRYPTION_KEY_ID!, key: Buffer.from(process.env.FIELD_ENCRYPTION_KEY!, "base64") }, demoPassword: DEFAULT_DEMO_PASSWORD },
    { log: () => undefined },
  );
}, 300_000);

afterAll(async () => {
  await owner?.$disconnect();
  await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`).catch(() => undefined);
  await admin.$disconnect();
});

describe.sequential("MOCK seed and purge", () => {
  it("the seed produces the stated volumes (BUILD_PROMPT §9), all flagged MOCK", async () => {
    const live: Record<string, number> = {};
    for (const t of Object.keys(VOLUMES)) live[t] = await countMock(owner, t, true);
    console.warn(`seed counts (database): ${JSON.stringify(live)}`);
    for (const [t, min] of Object.entries(VOLUMES)) expect(live[t], t).toBeGreaterThanOrEqual(min);
    expect(live).toMatchObject({ Department: 25, Doctor: 60, Service: 120, Package: 40, LabTest: 300, Medicine: 600, Camp: 12, Job: 25, GalleryItem: 30, Patient: 200, Appointment: 500, Testimonial: 3 });
    expect(live.Scheme! + live.Insurer!).toBe(20);
    // 6 to 8 FAQs per department, plus 60 general ones.
    const perDept = await owner.faq.groupBy({ by: ["departmentId"], where: { scope: "department" }, _count: { _all: true } });
    expect(perDept).toHaveLength(25);
    for (const g of perDept) {
      expect(g._count._all).toBeGreaterThanOrEqual(6);
      expect(g._count._all).toBeLessThanOrEqual(8);
    }
    expect(await owner.faq.count({ where: { scope: "general" } })).toBe(60);
    // Every medicine has batches; orders and bills exist across portals.
    expect(await owner.medicine.count({ where: { batches: { none: {} } } })).toBe(0);
    for (const t of ["Visit", "Bill", "Payment", "LabOrder", "PharmacyOrder", "AmbulanceRequest", "Referral", "Feedback", "Enquiry", "Application"]) expect(await countMock(owner, t, true), t).toBeGreaterThan(0);
    // Nothing the seed wrote is unflagged (every table that has a mock column).
    const tables = await owner.$queryRawUnsafe<{ table_name: string }[]>(`SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'mock'`);
    for (const { table_name } of tables) if (table_name !== "Role") expect(await countMock(owner, table_name, false), table_name).toBe(0);
    expect(counts.Doctor).toBe(60);
  });

  it("outside the test database the app and jobs logins cannot create MOCK rows; the schema owner (seed) can", async () => {
    for (const url of [APP, JOBS]) {
      const c = new PrismaClient({ datasourceUrl: url });
      try {
        await expect(c.holiday.create({ data: { date: new Date("2031-01-01T00:00:00Z"), nameEn: "x", nameTe: "x", mock: true } })).rejects.toThrow(/MOCK rows are created only by the seed/);
        const real = await c.holiday.create({ data: { date: new Date(url === APP ? "2031-01-02T00:00:00Z" : "2031-01-03T00:00:00Z"), nameEn: "real", nameTe: "real" } });
        expect(real.mock).toBe(false);
      } finally {
        await c.$disconnect();
      }
    }
  });

  it("the purge removes only MOCK rows: real rows survive, and a MOCK row a real record points at is kept and reported", async () => {
    // Real data next to the MOCK data, including a real appointment with a MOCK doctor.
    const realDept = await owner.department.create({ data: { slug: "real-cardiology", nameEn: "Real", nameTe: "రియల్", summaryEn: "x", summaryTe: "x", categoryKey: "medical" } });
    const realPatient = await owner.patient.create({ data: { uhid: "NMH-2031-999999", name: "Real Patient", mobile: "9988776655" } });
    const mockDoctor = await owner.doctor.findFirstOrThrow({ where: { mock: true }, include: { departments: true } });
    const start = new Date("2031-02-03T04:30:00Z");
    const realAppt = await owner.appointment.create({ data: { referenceCode: "AREAL0001", patientId: realPatient.id, departmentId: mockDoctor.departments[0]!.departmentId, doctorId: mockDoctor.id, slotStart: start, slotEnd: new Date(start.getTime() + 15 * 60_000), source: "reception" } });
    // A real record that names a MOCK demo account (e.g. a dead letter it resolved).
    const demoAdmin = await owner.user.findFirstOrThrow({ where: { username: "demo.admin" } });
    await owner.deadLetter.create({ data: { consumer: "test", payload: {}, error: "x", attempts: 1, resolvedAt: new Date(), resolvedById: demoAdmin.id } });
    // Real rows that reach MOCK rows through CASCADE and SET NULL foreign keys (not only RESTRICT).
    const mockCamp = await owner.camp.findFirstOrThrow({ where: { mock: true } });
    const realReg = await owner.campRegistration.create({ data: { campId: mockCamp.id, name: "Real Visitor", mobile: "9988776601" } }); // CASCADE
    const realSchedule = await owner.doctorSchedule.create({ data: { doctorId: mockDoctor.id, departmentId: mockDoctor.departments[0]!.departmentId, weekday: 0, startMinute: 600, endMinute: 660, room: "R1", floorTe: "1", floorEn: "1" } }); // CASCADE
    const mockPatient = await owner.patient.findFirstOrThrow({ where: { mock: true } });
    const mockReferrer = await owner.referrer.findFirstOrThrow({ where: { mock: true } });
    const realReferral = await owner.referral.create({ data: { refCode: "RREAL0001", referrerId: mockReferrer.id, patientName: "x", patientMobile: "9988776602", reason: "x", patientId: mockPatient.id } }); // SET NULL
    const mockBill = await owner.bill.findFirstOrThrow({ where: { mock: true, lines: { some: {} } }, include: { _count: { select: { lines: true } } } });
    const realPayment = await owner.payment.create({ data: { billId: mockBill.id, method: "cash", amountPaise: 100, status: "succeeded" } }); // RESTRICT, but its lines must stay too
    const realBefore: Record<string, number> = {};
    for (const t of MOCK_TABLES) realBefore[t] = await countMock(owner, t, false);

    const r = await purgeMock(JOBS);
    console.warn(`purge: deleted ${Object.values(r.deleted).reduce((a, b) => a + b, 0)} rows; kept ${JSON.stringify(r.blocked)}`);
    // The kept bill keeps its own MOCK patient too (Bill -> Patient), so it stays whole.
    const keptPatients = new Set([mockPatient.id, mockBill.patientId]).size;
    expect(r.blocked).toEqual({ Doctor: 1, Department: 1, User: 1, Camp: 1, Patient: keptPatients, Referrer: 1, Bill: 1 });
    // The kept demo account can never be used again with the published demo password.
    expect(r.disabledUsers).toBe(1);
    expect(await owner.user.findUniqueOrThrow({ where: { id: demoAdmin.id } })).toMatchObject({ status: "disabled", passwordHash: null });
    expect(r.deleted.Medicine).toBe(600);
    expect(r.deleted.Patient).toBe(200 - keptPatients);

    for (const t of MOCK_TABLES) expect(await countMock(owner, t, false), `real ${t} rows`).toBe(realBefore[t]);
    expect(await owner.department.findUnique({ where: { id: realDept.id } })).not.toBeNull();
    expect(await owner.appointment.findUnique({ where: { id: realAppt.id } })).not.toBeNull();
    // Nothing real was cascaded away or cut loose.
    expect(await owner.campRegistration.findUnique({ where: { id: realReg.id } })).not.toBeNull();
    expect(await owner.doctorSchedule.findUnique({ where: { id: realSchedule.id } })).not.toBeNull();
    expect((await owner.referral.findUniqueOrThrow({ where: { id: realReferral.id } })).patientId).toBe(mockPatient.id);
    expect(await owner.payment.findUnique({ where: { id: realPayment.id } })).not.toBeNull();
    // A kept MOCK parent keeps its link rows (a bill without its lines would break every later recalculation).
    expect(await owner.billLine.count({ where: { billId: mockBill.id } })).toBe(mockBill._count.lines);
    // What is left of the MOCK data is exactly what the purge reported as kept.
    const left: Record<string, number> = {};
    for (const t of MOCK_TABLES) left[t] = await countMock(owner, t, true);
    const reported = Object.fromEntries(Object.entries(r.blocked).filter(([t]) => (MOCK_TABLES as readonly string[]).includes(t)));
    expect(Object.fromEntries(Object.entries(left).filter(([, n]) => n > 0))).toEqual(reported);
    // A purge with nothing to do is harmless (idempotent).
    expect(Object.values((await purgeMock(JOBS)).deleted).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it("the app login cannot purge (only nmh_maintenance, through nmh_jobs, may delete MOCK rows)", async () => {
    const c = new PrismaClient({ datasourceUrl: APP });
    try {
      const d = await owner.department.findFirstOrThrow({ where: { mock: true } });
      await expect(c.$executeRawUnsafe(`SET ROLE nmh_maintenance`)).rejects.toThrow();
      await expect(c.appointment.deleteMany({ where: { departmentId: d.id } })).rejects.toThrow();
    } finally {
      await c.$disconnect();
    }
  });
});
