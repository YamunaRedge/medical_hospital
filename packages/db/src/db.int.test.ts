/**
 * Integration tests against the REAL Postgres from docker-compose.yml.
 * Precondition: `pnpm db:migrate` has run (scripts/test.ps1 and CI do this).
 * Three logins are exercised, as in production:
 *   owner (MIGRATION_DATABASE_URL), app (DATABASE_URL = nmh_app), jobs (JOBS_DATABASE_URL = nmh_jobs).
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient, type Prisma } from "@prisma/client";
import { evaluatePrivileges, readPrivilegeFacts } from "./index.ts";

const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is not set; integration tests need the docker-compose Postgres and .env`);
  return v;
};
const OWNER_URL = need("MIGRATION_DATABASE_URL");
const APP_URL = need("DATABASE_URL");
const JOBS_URL = need("JOBS_DATABASE_URL");

const owner = new PrismaClient({ datasourceUrl: OWNER_URL });
const app = new PrismaClient({ datasourceUrl: APP_URL });
const jobs = new PrismaClient({ datasourceUrl: JOBS_URL });
const tag = randomBytes(3).toString("hex");
const pkgRoot = fileURLToPath(new URL("..", import.meta.url));
// Unique per run (tag) and per call (counter), so tests never collide.
let uhidSeq = 0;
const uhidBase = parseInt(tag, 16) % 9000;
const uhid = () => `NMH-2026-${String(uhidBase * 100 + ++uhidSeq).padStart(6, "0")}`;

class Rollback extends Error {}
async function inRolledBackTx(db: PrismaClient, fn: (tx: Prisma.TransactionClient) => Promise<void>) {
  await expect(
    db.$transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

beforeAll(async () => {
  await Promise.all([owner.$connect(), app.$connect(), jobs.$connect()]);
});
afterAll(async () => {
  await Promise.all([owner.$disconnect(), app.$disconnect(), jobs.$disconnect()]);
});

describe("migrations", () => {
  it("all migrations are applied and finished", async () => {
    const rows = await owner.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`
      SELECT migration_name, finished_at FROM "_prisma_migrations" ORDER BY migration_name`;
    expect(rows.map((r) => r.migration_name)).toEqual(["20261103000000_init", "20261103000100_constraints_and_audit_guard", "20261104000000_protected_rows_delete_guard", "20261104000100_protected_rows_immutable_flags", "20261105000000_identity_mobile_and_file_upload", "20261106000000_session_family", "20261107000000_exchange_source_session", "20261108000000_search_and_uhid", "20261109000000_m4_guards", "20261110000000_m6_site", "20261111000000_m6_review", "20261112000000_book_test_contact"]);
    expect(rows.every((r) => r.finished_at !== null)).toBe(true);
  });

  it("migrations produce exactly schema.prisma (no drift)", async () => {
    const shadowDb = `nmh_shadow_${tag}`;
    await owner.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${shadowDb}`);
    await owner.$executeRawUnsafe(`CREATE DATABASE ${shadowDb}`);
    const shadow = OWNER_URL.replace(/\/([^/?]+)(\?|$)/, `/${shadowDb}$2`);
    const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
    try {
      // --exit-code: 0 = no difference, 2 = differences, 1 = error. execFileSync throws on non-zero.
      execFileSync(
        process.execPath,
        [prismaCli, "migrate", "diff", "--from-migrations", "prisma/migrations", "--to-schema-datamodel", "prisma/schema.prisma", "--shadow-database-url", shadow, "--exit-code"],
        { cwd: pkgRoot, stdio: "pipe", env: { ...process.env, DATABASE_URL: OWNER_URL } },
      );
    } catch (err) {
      const e = err as { status?: number; stdout?: Buffer; stderr?: Buffer };
      throw new Error(`schema drift (exit ${e.status}):\n${e.stdout?.toString()}\n${e.stderr?.toString()}`);
    } finally {
      await owner.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${shadowDb} WITH (FORCE)`);
    }
  });

  it("pg_trgm and btree_gist extensions are installed", async () => {
    const rows = await owner.$queryRaw<{ extname: string }[]>`SELECT extname FROM pg_extension WHERE extname IN ('pg_trgm', 'btree_gist') ORDER BY 1`;
    expect(rows.map((r) => r.extname)).toEqual(["btree_gist", "pg_trgm"]);
  });

  it("every foreign key in the live database is covered by an index", async () => {
    const rows = await owner.$queryRaw<{ tbl: string; fk: string }[]>`
      SELECT c.conrelid::regclass::text AS tbl, c.conname AS fk
      FROM pg_constraint c
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey
            AND (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] <@ c.conkey
        )`;
    expect(rows).toEqual([]);
  });
});

describe("least privilege", () => {
  it("the API login is not a superuser and does not own the tables", async () => {
    const [me] = await app.$queryRaw<{ usesuper: boolean; owner: string; me: string }[]>`
      SELECT u.usesuper, t.tableowner AS owner, current_user AS me
      FROM pg_user u, pg_tables t WHERE u.usename = current_user AND t.tablename = 'AuditLog'`;
    expect(me?.usesuper).toBe(false);
    expect(me?.owner).not.toBe(me?.me);
  });

  it("the API boot guard accepts only nmh_app; it refuses nmh_jobs (can SET ROLE nmh_maintenance) and the owner", async () => {
    expect(evaluatePrivileges(await readPrivilegeFacts(app))).toEqual({ ok: true });
    // nmh_jobs holds nmh_maintenance WITH INHERIT FALSE, SET TRUE: no inherited powers, but it can switch.
    const jobsFacts = await readPrivilegeFacts(jobs);
    expect(jobsFacts.hasMaintenance).toBe(true);
    expect(evaluatePrivileges(jobsFacts)).toMatchObject({ ok: false, reason: expect.stringMatching(/SET ROLE/) });
    expect(evaluatePrivileges(await readPrivilegeFacts(owner))).toMatchObject({ ok: false });
  });

  it("nmh_jobs cannot delete ledger rows without explicitly switching to nmh_maintenance", async () => {
    await expect(jobs.$executeRawUnsafe(`DELETE FROM "Payment" WHERE false`)).rejects.toThrow(/permission denied/i);
  });

  it("the API login may update only the processing columns of receipts and webhook events", async () => {
    await expect(app.$executeRawUnsafe(`UPDATE "WebhookEvent" SET "processedAt" = now() WHERE false`)).resolves.toBe(0);
    await expect(app.$executeRawUnsafe(`UPDATE "Receipt" SET "fileId" = NULL WHERE false`)).resolves.toBe(0);
    await expect(app.$executeRawUnsafe(`UPDATE "WebhookEvent" SET "payload" = '{}'::jsonb WHERE false`)).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRawUnsafe(`UPDATE "Receipt" SET "billId" = 'x' WHERE false`)).rejects.toThrow(/permission denied/i);
  });

  it("the API login can read and write data", async () => {
    await inRolledBackTx(app, async (tx) => {
      const p = await tx.patient.create({ data: { uhid: uhid(), name: `App ${tag}`, mobile: "9876543210", mock: true } });
      expect(p.id).toBeTruthy();
    });
  });

  it("the API login cannot run DDL, alter the audit log, or disable its trigger", async () => {
    await expect(app.$executeRawUnsafe(`CREATE TABLE nope_${tag} (id int)`)).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRawUnsafe(`ALTER TABLE "AuditLog" DISABLE TRIGGER audit_log_no_update_delete`)).rejects.toThrow(/must be owner|permission denied/i);
    const row = await app.auditLog.create({ data: { action: "test.write", entity: "Test", entityId: tag, mock: true } });
    await expect(app.$executeRaw`UPDATE "AuditLog" SET action = 'x' WHERE id = ${row.id}`).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRaw`DELETE FROM "AuditLog" WHERE id = ${row.id}`).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRawUnsafe(`TRUNCATE "AuditLog"`)).rejects.toThrow(/permission denied/i);
    await expect(app.$queryRawUnsafe(`SELECT 1 FROM "_prisma_migrations"`)).rejects.toThrow(/permission denied/i);
    // cleanup through the only permitted path
    await jobs.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`);
      await tx.$executeRaw`DELETE FROM "AuditLog" WHERE id = ${row.id}`;
    });
  });
});

describe("audit log is append-only", () => {
  it("even the table owner is refused UPDATE, DELETE and TRUNCATE by the trigger", async () => {
    const row = await owner.auditLog.create({ data: { action: "test.owner", entity: "Test", entityId: tag, mock: true } });
    await expect(owner.$executeRaw`UPDATE "AuditLog" SET action = 'x' WHERE id = ${row.id}`).rejects.toThrow(/append-only/);
    await expect(owner.$executeRaw`DELETE FROM "AuditLog" WHERE id = ${row.id}`).rejects.toThrow(/append-only/);
    await expect(owner.$executeRawUnsafe(`TRUNCATE "AuditLog"`)).rejects.toThrow(/append-only/);
    await jobs.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`);
      await tx.$executeRaw`DELETE FROM "AuditLog" WHERE id = ${row.id}`;
    });
    expect(await owner.auditLog.findUnique({ where: { id: row.id } })).toBeNull();
  });

  it("maintenance may delete MOCK rows only, and may only NULL personal fields (no forging)", async () => {
    await inRolledBackTx(jobs, async (tx) => {
      const real = await tx.auditLog.create({ data: { action: "test.real", entity: "Test", entityId: tag, ip: "10.0.0.1", before: { a: 1 }, mock: false } });
      await tx.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`);
      await tx.$executeRaw`UPDATE "AuditLog" SET ip = NULL, before = NULL WHERE id = ${real.id}`; // pseudonymise: allowed
      for (const [label, sql] of [
        ["rewrite action", tx.$executeRaw`UPDATE "AuditLog" SET action = 'x' WHERE id = ${real.id}`],
        ["forge after", tx.$executeRaw`UPDATE "AuditLog" SET after = '{"forged":true}'::jsonb WHERE id = ${real.id}`],
        ["delete real row", tx.$executeRaw`DELETE FROM "AuditLog" WHERE id = ${real.id}`],
      ] as const) {
        await tx.$executeRaw`SAVEPOINT s`;
        await expect(sql, label).rejects.toThrow(/append-only/);
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT s`;
      }
    });
  });
});

describe("clinical, financial and consent rows are never hard-deleted", () => {
  const seed = async (tx: Prisma.TransactionClient, mock: boolean, n: string) => {
    const p = await tx.patient.create({ data: { uhid: uhid(), name: `G${n} ${tag}`, mobile: "9876511111", mock } });
    const d = await tx.department.create({ data: { slug: `gd${n}-${tag}`, nameTe: "x", nameEn: "x", summaryTe: "x", summaryEn: "x", categoryKey: "medical", mock: true } });
    const v = await tx.visit.create({ data: { patientId: p.id, departmentId: d.id, type: "opd", mock } });
    const f = await tx.followUp.create({ data: { visitId: v.id, patientId: p.id, dueDate: new Date("2026-12-10") } });
    return { p, v, f };
  };
  const refused = async (tx: Prisma.TransactionClient, run: () => Promise<unknown>, label: string) => {
    await tx.$executeRaw`SAVEPOINT g`;
    await expect(run(), label).rejects.toThrow(/never hard-deleted/);
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT g`;
  };

  it("the table owner cannot DELETE or TRUNCATE real or mock rows", async () => {
    await inRolledBackTx(owner, async (tx) => {
      const { p, v, f } = await seed(tx, true, "o");
      await refused(tx, () => tx.$executeRaw`DELETE FROM "FollowUp" WHERE id = ${f.id}`, "owner child delete");
      await refused(tx, () => tx.$executeRaw`DELETE FROM "Visit" WHERE id = ${v.id}`, "owner visit delete");
      await refused(tx, () => tx.$executeRaw`DELETE FROM "Patient" WHERE id = ${p.id}`, "owner patient delete");
      await refused(tx, () => tx.$executeRawUnsafe(`TRUNCATE "Payment" CASCADE`), "owner truncate");
    });
  });

  it("the API login cannot hard-delete a patient", async () => {
    await inRolledBackTx(app, async (tx) => {
      const { p } = await seed(tx, false, "a");
      await refused(tx, () => tx.$executeRaw`DELETE FROM "Patient" WHERE id = ${p.id}`, "app patient delete");
    });
  });

  it("nmh_maintenance may purge MOCK rows (children via their mock parent) but never real ones", async () => {
    await inRolledBackTx(jobs, async (tx) => {
      const mock = await seed(tx, true, "m");
      const real = await seed(tx, false, "r");
      await tx.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`);
      await refused(tx, () => tx.$executeRaw`DELETE FROM "FollowUp" WHERE id = ${real.f.id}`, "real child");
      await refused(tx, () => tx.$executeRaw`DELETE FROM "Visit" WHERE id = ${real.v.id}`, "real visit");
      await refused(tx, () => tx.$executeRaw`DELETE FROM "Patient" WHERE id = ${real.p.id}`, "real patient");
      expect(await tx.$executeRaw`DELETE FROM "FollowUp" WHERE id = ${mock.f.id}`).toBe(1);
      expect(await tx.$executeRaw`DELETE FROM "Visit" WHERE id = ${mock.v.id}`).toBe(1);
      expect(await tx.$executeRaw`DELETE FROM "Patient" WHERE id = ${mock.p.id}`).toBe(1);
    });
  });

  it("the mock flag cannot be flipped and a child cannot be re-parented (no laundering a real row into the purge)", async () => {
    const immutable = /cannot change after insert/;
    const refusedWith = async (tx: Prisma.TransactionClient, run: () => Promise<unknown>, re: RegExp, label: string) => {
      await tx.$executeRaw`SAVEPOINT f`;
      await expect(run(), label).rejects.toThrow(re);
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT f`;
    };
    await inRolledBackTx(app, async (tx) => {
      const real = await seed(tx, false, "fr");
      const mock = await seed(tx, true, "fm");
      await refusedWith(tx, () => tx.$executeRaw`UPDATE "Patient" SET mock = true WHERE id = ${real.p.id}`, immutable, "flip real->mock");
      await refusedWith(tx, () => tx.$executeRaw`UPDATE "Visit" SET mock = false WHERE id = ${mock.v.id}`, immutable, "flip mock->real");
      await refusedWith(tx, () => tx.$executeRaw`UPDATE "FollowUp" SET "visitId" = ${mock.v.id} WHERE id = ${real.f.id}`, immutable, "re-parent child");
      // ordinary updates still work, including a no-op write of the same flag
      expect(await tx.$executeRaw`UPDATE "Patient" SET name = 'Renamed', mock = false WHERE id = ${real.p.id}`).toBe(1);
      // (te/en pairs must be set together: the generic *_pair CHECK)
      expect(await tx.$executeRaw`UPDATE "FollowUp" SET "noteTe" = 'మళ్ళీ కాల్ చేయండి', "noteEn" = 'call back' WHERE id = ${real.f.id}`).toBe(1);
    });
  });

  it("M4: front-desk and admissions records are delete-guarded too (real: never; MOCK: only by maintenance; flag immutable)", async () => {
    await inRolledBackTx(jobs, async (tx) => {
      const mk = async (mock: boolean, n: string) => ({
        fb: await tx.feedback.create({ data: { rating: 4, channel: "qr", mock } }),
        amb: await tx.ambulanceRequest.create({ data: { refCode: `AMB${tag}${n}`.slice(0, 20), callerName: "x", callerMobile: "9876543210", locationText: "x", mock } }),
        br: await tx.bloodRequest.create({ data: { refCode: `BR${tag}${n}`, patientName: "x", group: "O_POS", unitsNeeded: 1, contactMobile: "9876543210", mock } }),
        enq: await tx.enquiry.create({ data: { refCode: `E${tag}${n}`, name: "x", mobile: "9876543210", mock } }),
      });
      const real = await mk(false, "r");
      const mock = await mk(true, "m");
      for (const [t, id] of [["Feedback", real.fb.id], ["AmbulanceRequest", real.amb.id], ["BloodRequest", real.br.id], ["Enquiry", real.enq.id]] as const) {
        await refused(tx, () => tx.$executeRawUnsafe(`DELETE FROM "${t}" WHERE id = $1`, id), `jobs ${t} delete`);
      }
      await tx.$executeRaw`SAVEPOINT f`;
      await expect(tx.$executeRaw`UPDATE "Feedback" SET mock = true WHERE id = ${real.fb.id}`).rejects.toThrow(/cannot change after insert/);
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT f`;
      await tx.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`);
      await refused(tx, () => tx.$executeRaw`DELETE FROM "Feedback" WHERE id = ${real.fb.id}`, "maintenance real feedback");
      expect(await tx.$executeRaw`DELETE FROM "Feedback" WHERE id = ${mock.fb.id}`).toBe(1);
      expect(await tx.$executeRaw`DELETE FROM "AmbulanceRequest" WHERE id = ${mock.amb.id}`).toBe(1);
    });
  });

  it("M4: evidence links are RESTRICT (a receipt keeps its payment, an order keeps its store order and prescription upload)", async () => {
    const rows = await owner.$queryRaw<{ name: string; rule: string }[]>`
      SELECT tc.constraint_name AS name, rc.delete_rule AS rule FROM information_schema.table_constraints tc
      JOIN information_schema.referential_constraints rc ON rc.constraint_name = tc.constraint_name
      WHERE tc.constraint_name IN ('PharmacyOrder_rxFileId_fkey', 'PharmacyOrder_storeOrderId_fkey', 'LabOrder_storeOrderId_fkey', 'Bill_storeOrderId_fkey', 'Receipt_paymentId_fkey')`;
    expect(rows).toHaveLength(5);
    for (const r of rows) expect(r.rule, r.name).toBe("RESTRICT");
  });

  it("financial evidence without a mock flag (WebhookEvent) cannot be deleted even by nmh_maintenance", async () => {
    // Everything happens inside one rolled-back transaction, so no undeletable row is left behind.
    await inRolledBackTx(jobs, async (tx) => {
      const ev = await tx.webhookEvent.create({ data: { provider: "mock", providerEventId: `ev-${tag}`, eventType: "test", signatureValid: true, payload: {} } });
      await tx.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`);
      await refused(tx, () => tx.$executeRaw`DELETE FROM "WebhookEvent" WHERE id = ${ev.id}`, "maintenance webhook delete");
    });
  });
});

describe("constraints", () => {
  it("UHID is unique", async () => {
    await inRolledBackTx(app, async (tx) => {
      const u = uhid();
      await tx.patient.create({ data: { uhid: u, name: `T ${tag}`, mobile: "9876543210", mock: true } });
      await expect(tx.patient.create({ data: { uhid: u, name: "Dup", mobile: "9876543211", mock: true } })).rejects.toMatchObject({ code: "P2002" });
    });
  });

  it("mobile format is enforced; mobile may be NULL only for an erased patient", async () => {
    await expect(app.patient.create({ data: { uhid: uhid(), name: "Bad", mobile: "12345", mock: true } })).rejects.toThrow(/Patient_mobile_fmt/);
    await expect(app.patient.create({ data: { uhid: uhid(), name: "NoMobile", mock: true } })).rejects.toThrow(/Patient_mobile_fmt/);
    await inRolledBackTx(app, async (tx) => {
      const p = await tx.patient.create({ data: { uhid: uhid(), name: "Erased", erasedAt: new Date(), mock: true } });
      expect(p.mobile).toBeNull();
    });
    await expect(app.patient.create({ data: { uhid: "X-1", name: "Bad", mobile: "9876543210", mock: true } })).rejects.toThrow(/Patient_uhid_fmt/);
    await expect(app.patient.create({ data: { uhid: uhid(), name: "A", mobile: "9876543210", aadhaarLast4: "1234", mock: true } })).rejects.toThrow(/Patient_aadhaar_consent_chk/);
  });

  it("stock can never go negative and paise can never be negative", async () => {
    await inRolledBackTx(app, async (tx) => {
      const med = await tx.medicine.create({
        data: { sku: `SKU-${tag}`, slug: `med-${tag}`, genericName: "Paracetamol", brandName: "Test", brandNameTe: "టెస్ట్", strength: "500 mg", form: "tablet", hsnCode: "3004", gstRateBp: 1200, mrpPaise: 2500, mock: true },
      });
      await expect(tx.stockBatch.create({ data: { medicineId: med.id, batchNo: "B1", expiryDate: new Date("2027-01-01"), qty: -1, costPaise: 100, mrpPaise: 200, mock: true } })).rejects.toThrow(/StockBatch_qty_nonneg/);
    });
    await expect(
      app.medicine.create({ data: { sku: `S2-${tag}`, slug: `m2-${tag}`, genericName: "g", brandName: "b", brandNameTe: "బ", strength: "s", form: "tablet", hsnCode: "3004", gstRateBp: 1200, mrpPaise: -5, mock: true } }),
    ).rejects.toThrow(/Medicine_mrpPaise_nonneg/);
  });

  it("a doctor cannot be double-booked (same or overlapping slot); a cancelled slot can be rebooked", async () => {
    await inRolledBackTx(app, async (tx) => {
      const p = await tx.patient.create({ data: { uhid: uhid(), name: `P ${tag}`, mobile: "9876500000", mock: true } });
      const d = await tx.department.create({ data: { slug: `dep-${tag}`, nameTe: "హృదయ", nameEn: "Cardio", summaryTe: "x", summaryEn: "x", categoryKey: "medical", mock: true } });
      const doc = await tx.doctor.create({ data: { slug: `doc-${tag}`, nameTe: "డా", nameEn: "Dr T", qualificationsTe: "x", qualificationsEn: "MBBS", mock: true } });
      const at = (h: number, m: number) => new Date(Date.UTC(2026, 11, 1, h, m));
      const base = { patientId: p.id, departmentId: d.id, doctorId: doc.id, source: "web" as const, mock: true };
      const first = await tx.appointment.create({ data: { ...base, referenceCode: `A1-${tag}`, slotStart: at(4, 30), slotEnd: at(4, 40) } });

      await tx.$executeRaw`SAVEPOINT dup`;
      await expect(tx.appointment.create({ data: { ...base, referenceCode: `A2-${tag}`, slotStart: at(4, 30), slotEnd: at(4, 40) } })).rejects.toThrow();
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT dup`;

      await tx.$executeRaw`SAVEPOINT overlap`;
      await expect(tx.appointment.create({ data: { ...base, referenceCode: `A3-${tag}`, slotStart: at(4, 35), slotEnd: at(4, 50) } })).rejects.toThrow(/Appointment_no_overlap_excl/);
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT overlap`;

      // the adjacent slot is fine ([) ranges)
      await tx.appointment.create({ data: { ...base, referenceCode: `A4-${tag}`, slotStart: at(4, 40), slotEnd: at(4, 50) } });

      await tx.appointment.update({ where: { id: first.id }, data: { status: "cancelled", activeSlot: null, cancelledAt: new Date() } });
      const again = await tx.appointment.create({ data: { ...base, referenceCode: `A5-${tag}`, slotStart: at(4, 30), slotEnd: at(4, 40) } });
      expect(again.activeSlot).toBe(true);
    });
  });

  it("a cancelled appointment must release its slot (active-slot invariant)", async () => {
    await inRolledBackTx(app, async (tx) => {
      const p = await tx.patient.create({ data: { uhid: uhid(), name: `P2 ${tag}`, mobile: "9876500001", mock: true } });
      const d = await tx.department.create({ data: { slug: `dep2-${tag}`, nameTe: "x", nameEn: "x", summaryTe: "x", summaryEn: "x", categoryKey: "medical", mock: true } });
      await expect(
        tx.appointment.create({ data: { referenceCode: `A6-${tag}`, patientId: p.id, departmentId: d.id, slotStart: new Date("2026-12-01T05:00:00Z"), slotEnd: new Date("2026-12-01T05:10:00Z"), source: "web", status: "cancelled", activeSlot: true, mock: true } }),
      ).rejects.toThrow(/Appointment_active_slot_chk/);
    });
  });

  it("NULL cannot slip past marker CHECKs (a NULL CHECK result would otherwise pass)", async () => {
    await inRolledBackTx(app, async (tx) => {
      const p = await tx.patient.create({ data: { uhid: uhid(), name: `P4 ${tag}`, mobile: "9876500003", mock: true } });
      const d = await tx.department.create({ data: { slug: `dep4-${tag}`, nameTe: "x", nameEn: "x", summaryTe: "x", summaryEn: "x", categoryKey: "medical", mock: true } });
      await tx.$executeRaw`SAVEPOINT a`;
      await expect(
        tx.appointment.create({ data: { referenceCode: `A7-${tag}`, patientId: p.id, departmentId: d.id, slotStart: new Date("2026-12-02T05:00:00Z"), slotEnd: new Date("2026-12-02T05:10:00Z"), source: "web", status: "booked", activeSlot: null, mock: true } }),
      ).rejects.toThrow(/Appointment_active_slot_chk/);
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT a`;
      await tx.$executeRaw`SAVEPOINT b`;
      await expect(tx.consent.create({ data: { patientId: p.id, purpose: "treatment", textVersion: "v1", locale: "te", channel: "web", active: null, mock: true } })).rejects.toThrow(/Consent_active_marker_chk/);
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT b`;
      await tx.consent.create({ data: { patientId: p.id, purpose: "treatment", textVersion: "v1", locale: "te", channel: "web", mock: true } });
      await expect(tx.consent.create({ data: { patientId: p.id, purpose: "treatment", textVersion: "v2", locale: "te", channel: "web", mock: true } })).rejects.toMatchObject({ code: "P2002" });
    });
  });

  it("ledger rows are append-only for the API login", async () => {
    await inRolledBackTx(owner, async (tx) => {
      const med = await tx.medicine.create({ data: { sku: `L-${tag}`, slug: `l-${tag}`, genericName: "g", brandName: "b", brandNameTe: "బ", strength: "s", form: "tablet", hsnCode: "3004", gstRateBp: 0, mrpPaise: 100, mock: true } });
      await tx.stockMovement.create({ data: { medicineId: med.id, type: "receive", qtyDelta: 10, mock: true } });
    });
    await expect(app.$executeRawUnsafe(`UPDATE "StockMovement" SET "qtyDelta" = 1 WHERE false`)).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRawUnsafe(`DELETE FROM "Payment" WHERE false`)).rejects.toThrow(/permission denied/i);
  });

  it("clinical records cannot be deleted through their parent (Restrict)", async () => {
    await inRolledBackTx(app, async (tx) => {
      const user = await tx.user.create({ data: { displayName: `Dr ${tag}`, username: `dr-${tag}`, mock: true } });
      const p = await tx.patient.create({ data: { uhid: uhid(), name: `P3 ${tag}`, mobile: "9876500002", mock: true } });
      const d = await tx.department.create({ data: { slug: `dep3-${tag}`, nameTe: "x", nameEn: "x", summaryTe: "x", summaryEn: "x", categoryKey: "medical", mock: true } });
      const v = await tx.visit.create({ data: { patientId: p.id, departmentId: d.id, type: "opd", mock: true } });
      await tx.consultationNote.create({ data: { visitId: v.id, authorUserId: user.id, bodyEnc: "ciphertext", keyId: "dev-1" } });
      await expect(tx.visit.delete({ where: { id: v.id } })).rejects.toThrow();
    });
  });

  it("optional te/en pairs are both set or both empty", async () => {
    await expect(
      app.doctor.create({ data: { slug: `pair-${tag}`, nameTe: "x", nameEn: "x", qualificationsTe: "x", qualificationsEn: "x", aboutTe: "తెలుగు మాత్రమే", mock: true } }),
    ).rejects.toThrow(/Doctor_aboutTe_pair/);
  });
});
