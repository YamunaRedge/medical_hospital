/**
 * MOCK purge: deletes every row with mock = true (and the link rows of MOCK parents), and
 * nothing else. Run before launch: `pnpm db:purge-mock` (scripts/purge-mock.ps1).
 *
 * It connects as nmh_jobs and switches to nmh_maintenance inside the transaction, the only role
 * the hard-delete guard lets delete MOCK rows. Tables go children-first.
 *
 * KEEP SET (computed first, from the live foreign keys in pg_catalog): a MOCK row is kept when a
 * row that survives the purge points at it, whatever the FK's ON DELETE rule. Without this, a
 * CASCADE would silently delete real rows (a real camp registration on a MOCK camp) and a SET NULL
 * would silently cut real evidence (a real referral naming a MOCK patient). A surviving row is:
 *  - a real row (mock = false) of a table with a mock flag: keeps its parents through ANY FK;
 *  - a kept MOCK row: keeps its parents through CASCADE / RESTRICT (it must stay intact), not
 *    through SET NULL (nulling a field of MOCK data harms nothing);
 *  - a link row without a mock flag (BillLine, PrescriptionItem, ...): survives with its parent;
 *  - a support row of a table outside the plan (Session, Cart, QueueStat, ...): it belongs to its
 *    parent and goes with it (CASCADE / SET NULL); only a RESTRICT link from it keeps the parent.
 * This repeats to a fixpoint. Link rows of a kept parent are kept with it (a kept bill keeps its
 * lines). Kept MOCK rows are counted and reported. A FK violation that still happens (should not)
 * falls back to row-by-row deletes, so the purge never aborts half-way and never deletes real rows.
 */
import { PrismaClient, type Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/** A table's rows go if `mock`, or (link tables without a mock flag) if their parent row goes. */
type Rule = "mock" | { fk: string; parent: string };
const parent = (fk: string, table: string): Rule => ({ fk, parent: table });
export const PURGE_PLAN: [string, Rule][] = [
  ["Message", "mock"],
  ["LabResult", "mock"],
  ["LabReport", parent("labOrderId", "LabOrder")],
  ["Sample", parent("labOrderId", "LabOrder")],
  ["LabOrderItem", parent("labOrderId", "LabOrder")],
  ["StockMovement", "mock"],
  ["PharmacyOrderItem", parent("orderId", "PharmacyOrder")],
  ["Refund", "mock"],
  ["Receipt", "mock"],
  ["Payment", "mock"],
  ["PaymentIntent", "mock"],
  ["SchemeClaim", "mock"],
  ["BillLine", parent("billId", "Bill")],
  ["Bill", "mock"],
  ["LabOrder", "mock"],
  ["PharmacyOrder", "mock"],
  ["StoreOrder", "mock"],
  ["Order", "mock"],
  ["PrescriptionItem", parent("prescriptionId", "Prescription")],
  ["Prescription", "mock"],
  ["FollowUp", parent("visitId", "Visit")],
  ["ConsultationNote", "mock"],
  ["QueueToken", "mock"],
  ["Visit", "mock"],
  ["Waitlist", "mock"],
  ["Appointment", "mock"],
  ["Complaint", "mock"],
  ["Feedback", "mock"],
  ["CallbackRequest", "mock"],
  ["AmbulanceRequest", "mock"],
  ["Vehicle", "mock"],
  ["Driver", "mock"],
  ["Referral", "mock"],
  ["BloodRequest", "mock"],
  ["BloodStock", "mock"],
  ["DonorRegistration", "mock"],
  ["ApplicationDocument", parent("applicationId", "Application")],
  ["Application", "mock"],
  ["Enquiry", "mock"],
  ["Intake", "mock"],
  ["Alumni", "mock"],
  ["EventRegistration", "mock"],
  ["Event", "mock"],
  ["Notice", "mock"],
  ["Course", "mock"],
  ["Faculty", "mock"],
  ["CollegeDepartment", "mock"],
  ["Consent", "mock"],
  ["FamilyLink", "mock"],
  ["PatientSchemeCard", "mock"],
  ["DataRequest", "mock"],
  ["Substitution", "mock"],
  ["StockBatch", "mock"],
  ["Medicine", "mock"],
  ["LabConsumableMovement", "mock"],
  ["LabConsumable", "mock"],
  ["Faq", "mock"],
  ["Testimonial", "mock"],
  ["GalleryItem", "mock"],
  ["Banner", "mock"],
  ["PopupRule", "mock"],
  ["CampRegistration", "mock"],
  ["Camp", "mock"],
  ["JobApplication", "mock"],
  ["Job", "mock"],
  ["Accreditation", "mock"],
  ["ContentBlock", "mock"],
  ["Page", "mock"],
  ["DoctorSchedule", "mock"],
  ["DoctorLeave", "mock"],
  ["Holiday", "mock"],
  ["ServiceDoctor", parent("serviceId", "Service")],
  ["ServiceLabTest", parent("serviceId", "Service")],
  ["PackageItem", parent("packageId", "Package")],
  ["PackageDepartment", parent("packageId", "Package")],
  ["DoctorDepartment", parent("doctorId", "Doctor")],
  ["Service", "mock"],
  ["ServiceCategory", "mock"],
  ["Package", "mock"],
  ["LabTest", "mock"],
  ["LabCategory", "mock"],
  ["Scheme", "mock"],
  ["Insurer", "mock"],
  ["Doctor", "mock"],
  ["Department", "mock"],
  ["MediaAsset", "mock"],
  ["FileObject", "mock"],
  ["SearchSynonym", "mock"],
  ["NotificationTemplate", "mock"],
  ["Setting", "mock"],
  ["Referrer", "mock"],
  ["User", "mock"],
  ["Patient", "mock"],
  ["AuditLog", "mock"],
];

export interface PurgeResult {
  deleted: Record<string, number>;
  blocked: Record<string, number>;
  files: { bucket: string; key: string }[];
  /** MOCK accounts that could not be deleted and were disabled instead. */
  disabledUsers: number;
}

async function savepoint<T>(tx: Tx, name: string, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  await tx.$executeRawUnsafe(`SAVEPOINT ${name}`);
  try {
    const value = await fn();
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${name}`);
    return { ok: true, value };
  } catch (error) {
    await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${name}`);
    return { ok: false, error };
  }
}

interface Fk {
  child: string;
  col: string;
  parent: string;
  parentCol: string;
  /** pg confdeltype: a = no action, r = restrict, c = cascade, n = set null, d = set default */
  onDelete: string;
}

/** Every single-column FK in this schema (all of ours are). Names come from pg_catalog, not input. */
async function foreignKeys(tx: Tx): Promise<Fk[]> {
  return tx.$queryRawUnsafe<Fk[]>(`
    SELECT cl.relname::text AS child, a.attname::text AS col, pl.relname::text AS parent, pa.attname::text AS "parentCol", c.confdeltype::text AS "onDelete"
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_class pl ON pl.oid = c.confrelid
    JOIN pg_namespace ns ON ns.oid = cl.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = c.confkey[1]
    WHERE c.contype = 'f' AND ns.nspname = current_schema() AND array_length(c.conkey, 1) = 1`);
}

const RULES = new Map(PURGE_PLAN);
const q = (ident: string) => `"${ident.replace(/"/g, '""')}"`;
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
/** Tables with an `id` column. Composite-key link tables have none: they survive with their parent. */
const withId = new Set<string>();
const kept = (table: string, a: string) => (withId.has(table) ? `EXISTS (SELECT 1 FROM purge_keep k WHERE k.tbl = ${lit(table)} AND k.id = ${a}.id::text)` : "FALSE");

/** SQL: row `a` of `table` is deleted by this pass. Null: the plan never deletes from that table. */
function goes(table: string, a: string): string | null {
  const rule = RULES.get(table);
  if (!rule) return null;
  if (rule === "mock") return `(${a}.mock AND NOT ${kept(table, a)})`;
  const p = `${a}_p`;
  return `(${a}.${q(rule.fk)} IN (SELECT ${p}.id FROM ${q(rule.parent)} ${p} WHERE ${goes(rule.parent, p)}) AND NOT ${kept(table, a)})`;
}

/** SQL: row `a` of the FK's child table survives AND must keep the parent it points at. Null: never. */
function keepsParent(fk: Fk, a: string): string | null {
  const rule = RULES.get(fk.child);
  if (rule === "mock") return fk.onDelete === "n" ? `(NOT ${a}.mock)` : `(NOT ${a}.mock OR ${kept(fk.child, a)})`;
  if (rule) return `(NOT ${goes(fk.child, a)})`;
  // A support table outside the plan: its rows go with the parent, unless the FK blocks the delete.
  return fk.onDelete === "r" || fk.onDelete === "a" ? "TRUE" : null;
}

/** Fills purge_keep to a fixpoint; returns the kept MOCK rows per table. */
async function computeKeep(tx: Tx): Promise<Record<string, number>> {
  await tx.$executeRawUnsafe(`CREATE TEMP TABLE IF NOT EXISTS purge_keep (tbl text NOT NULL, id text NOT NULL, PRIMARY KEY (tbl, id)) ON COMMIT DROP`);
  withId.clear();
  for (const r of await tx.$queryRawUnsafe<{ t: string }[]>(`SELECT table_name::text AS t FROM information_schema.columns WHERE table_schema = current_schema() AND column_name = 'id'`)) withId.add(r.t);
  // A FK whose parent has no id column cannot have its parent rows kept one by one; none of ours do.
  const fks = (await foreignKeys(tx)).filter((f) => RULES.has(f.parent) && withId.has(f.parent));
  for (let round = 0; round < 100; round++) {
    let added = 0;
    for (const fk of fks) {
      const keeps = keepsParent(fk, "c");
      if (!keeps) continue;
      added += await tx.$executeRawUnsafe(
        `INSERT INTO purge_keep (tbl, id)
         SELECT ${lit(fk.parent)}, p.id::text FROM ${q(fk.parent)} p
         WHERE ${goes(fk.parent, "p")} AND EXISTS (SELECT 1 FROM ${q(fk.child)} c WHERE c.${q(fk.col)} = p.${q(fk.parentCol)} AND ${keeps})
         ON CONFLICT DO NOTHING`,
      );
    }
    if (!added) break;
  }
  const rows = await tx.$queryRawUnsafe<{ tbl: string; n: bigint }[]>(`SELECT tbl, count(*) AS n FROM purge_keep GROUP BY tbl`);
  return Object.fromEntries(rows.filter((r) => RULES.get(r.tbl) === "mock").map((r) => [r.tbl, Number(r.n)]));
}

const isFkViolation = (e: unknown) => /23503|foreign key/i.test(String((e as { code?: string; message?: string }).message ?? "")) || (e as { meta?: { code?: string } }).meta?.code === "23503";

/** `jobsUrl` must be the nmh_jobs login (it may SET ROLE nmh_maintenance; the app login may not). */
export async function purgeMock(jobsUrl: string, log: (line: string) => void = () => undefined): Promise<PurgeResult> {
  const db = new PrismaClient({ datasourceUrl: jobsUrl });
  const result: PurgeResult = { deleted: {}, blocked: {}, files: [], disabledUsers: 0 };
  try {
    // Remember the MOCK files' objects first (the caller removes them from storage after the commit).
    result.files = await db.fileObject.findMany({ where: { mock: true }, select: { bucket: true, key: true } });
    for (let pass = 1; pass <= 4; pass++) {
      const before = Object.values(result.deleted).reduce((a, b) => a + b, 0);
      result.blocked = {};
      await db.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`);
          // Identifiers come from PURGE_PLAN and pg_catalog only: no input reaches this SQL.
          result.blocked = await computeKeep(tx);
          for (const [table] of PURGE_PLAN) {
            const where = goes(table, "t")!;
            const bulk = await savepoint(tx, "purge_bulk", () => tx.$executeRawUnsafe(`DELETE FROM ${q(table)} t WHERE ${where}`));
            if (bulk.ok) {
              if (bulk.value) result.deleted[table] = (result.deleted[table] ?? 0) + bulk.value;
              continue;
            }
            if (!isFkViolation(bulk.error)) throw bulk.error;
            // Something real still points at some of these rows: delete the others one by one.
            const ids = await tx.$queryRawUnsafe<{ id: string }[]>(`SELECT t.id::text AS id FROM ${q(table)} t WHERE ${where}`);
            let deleted = 0;
            let blocked = 0;
            for (const { id } of ids) {
              const one = await savepoint(tx, "purge_row", () => tx.$executeRawUnsafe(`DELETE FROM ${q(table)} WHERE id::text = $1`, id));
              if (one.ok) deleted += one.value;
              else if (isFkViolation(one.error)) blocked++;
              else throw one.error;
            }
            if (deleted) result.deleted[table] = (result.deleted[table] ?? 0) + deleted;
            if (blocked) result.blocked[table] = (result.blocked[table] ?? 0) + blocked;
          }
        },
        { timeout: 600_000, maxWait: 30_000 },
      );
      // Another pass only helps when a row-by-row fallback ran (a FK the keep set did not foresee).
      const progress = Object.values(result.deleted).reduce((a, b) => a + b, 0) - before;
      if (!Object.keys(result.blocked).length || progress === 0) break;
    }
    // A MOCK (demo) account that real records still reference cannot be deleted. It must never
    // stay usable with the published demo password: disable it, drop the password, end its sessions.
    result.disabledUsers = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`);
      await tx.$executeRawUnsafe(`UPDATE "Session" SET "revokedAt" = now() WHERE "revokedAt" IS NULL AND "userId" IN (SELECT id FROM "User" WHERE mock)`);
      return tx.$executeRawUnsafe(`UPDATE "User" SET status = 'disabled', "passwordHash" = NULL WHERE mock`);
    });
    if (result.disabledUsers) log(`  User: ${result.disabledUsers} MOCK account(s) kept but disabled (password removed, sessions revoked)`);
    for (const [table, n] of Object.entries(result.blocked)) log(`  ${table}: ${n} MOCK row(s) kept because real records still reference them`);
    const keptFiles = new Set((await db.fileObject.findMany({ where: { mock: true }, select: { key: true } })).map((f) => f.key));
    result.files = result.files.filter((f) => !keptFiles.has(f.key));
    return result;
  } finally {
    await db.$disconnect();
  }
}
