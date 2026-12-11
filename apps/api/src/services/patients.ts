/**
 * Patients: registration with duplicate detection, search, access control, family links and
 * consents (DPDP).
 *  - UHID = NMH-<registration year>-<6-digit sequence> (DB sequence patient_uhid_seq).
 *  - Duplicate: same mobile AND a similar name (pg_trgm similarity >= 0.6, or the same date of
 *    birth with similarity >= 0.4). Registration then answers 409 duplicate_suspected with the
 *    candidates, unless staff confirm it is a different person (confirmNotDuplicate).
 *  - Access: staff need patient.read / patient.create; a patient account reaches only its own
 *    record and its linked family members. Anything else is "not found" (no IDOR oracle).
 */
import type { FastifyRequest } from "fastify";
import { CONSENT_TEXTS, type ConsentPurpose, type PatientInput } from "@nmh/contracts";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { istDateOf } from "../domain/slots.ts";
import { ApiError } from "../errors.ts";
import { afterCursor, decodeCursor, pageResult } from "../lib/cursor.ts";

type Tx = Prisma.TransactionClient;
type PatientRow = Prisma.PatientGetPayload<object>;

export function patientOut(p: PatientRow) {
  return {
    id: p.id,
    uhid: p.uhid,
    name: p.name,
    nameTe: p.nameTe,
    dob: p.dob ? p.dob.toISOString().slice(0, 10) : null,
    ageYears: p.ageYears,
    gender: p.gender,
    mobile: p.mobile,
    villageTown: p.villageTown,
    district: p.district,
    preferredLocale: p.preferredLocale,
    mergedIntoId: p.mergedIntoId,
    createdAt: p.createdAt.toISOString(),
  };
}

export interface Candidate {
  id: string;
  uhid: string;
  name: string;
  dob: string | null;
  similarity: number;
}

export async function findDuplicates(db: Tx | Deps["db"], mobile: string, name: string, dob?: string | null): Promise<Candidate[]> {
  const rows = await db.$queryRaw<{ id: string; uhid: string; name: string; dob: Date | null; sim: number }[]>`
    SELECT id, uhid, name, dob, similarity(lower(name), lower(${name}))::float8 AS sim
    FROM "Patient"
    WHERE mobile = ${mobile} AND "erasedAt" IS NULL AND "mergedIntoId" IS NULL
      AND (similarity(lower(name), lower(${name})) >= 0.6
           OR (${dob ?? null}::date IS NOT NULL AND dob = ${dob ?? null}::date AND similarity(lower(name), lower(${name})) >= 0.4))
    ORDER BY sim DESC
    LIMIT 5`;
  return rows.map((r) => ({ id: r.id, uhid: r.uhid, name: r.name, dob: r.dob ? r.dob.toISOString().slice(0, 10) : null, similarity: Math.round(r.sim * 100) / 100 }));
}

async function nextUhid(tx: Tx, now: Date): Promise<string> {
  const [row] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('patient_uhid_seq') AS n`;
  return `NMH-${istDateOf(now).slice(0, 4)}-${String(row!.n).padStart(6, "0")}`;
}

const data = (i: Omit<PatientInput, "confirmNotDuplicate">) => ({
  name: i.name,
  nameTe: i.nameTe ?? null,
  dob: i.dob ? new Date(`${i.dob}T00:00:00Z`) : null,
  ageYears: i.ageYears ?? null,
  gender: i.gender,
  mobile: i.mobile,
  altMobile: i.altMobile ?? null,
  email: i.email ?? null,
  addressLine: i.addressLine ?? null,
  villageTown: i.villageTown ?? null,
  district: i.district ?? null,
  pincode: i.pincode ?? null,
  preferredLocale: i.preferredLocale,
});

/** Creates a patient inside the caller's transaction (used by registration and by booking). */
export async function createPatientTx(tx: Tx, deps: Deps, req: FastifyRequest, input: PatientInput): Promise<PatientRow> {
  const dups = await findDuplicates(tx, input.mobile, input.name, input.dob);
  if (dups.length && !input.confirmNotDuplicate) {
    throw new ApiError("duplicate_suspected", "A patient with this mobile and a similar name already exists", { candidates: dups });
  }
  const p = await tx.patient.create({ data: { ...data(input), uhid: await nextUhid(tx, deps.now()) } });
  await writeAudit(tx, metaOf(req), { action: "patient.create", entity: "Patient", entityId: p.id, after: snapshot({ uhid: p.uhid, viaDuplicateOverride: dups.length > 0 }) });
  await emitEvent(tx, "patient.created", { type: "Patient", id: p.id }, { patientId: p.id, viaDuplicateOverride: dups.length > 0 });
  return p;
}

export class PatientService {
  constructor(private readonly deps: Deps) {}

  /** The patient ids a patient account may act for: itself and its family members. */
  async reachable(auth: AuthContext): Promise<Set<string>> {
    if (!auth.patientId) return new Set();
    const links = await this.deps.db.familyLink.findMany({ where: { ownerPatientId: auth.patientId }, select: { memberPatientId: true } });
    return new Set([auth.patientId, ...links.map((l) => l.memberPatientId)]);
  }

  async assertCanRead(auth: AuthContext, patientId: string): Promise<void> {
    if (auth.permissions.has("patient.read")) return;
    if (auth.roles.includes("patient") && (await this.reachable(auth)).has(patientId)) return;
    throw new ApiError("not_found", "Patient not found");
  }

  async assertCanWrite(auth: AuthContext, patientId: string): Promise<void> {
    if (auth.permissions.has("patient.create")) return;
    if (auth.roles.includes("patient") && (await this.reachable(auth)).has(patientId)) return;
    throw new ApiError("not_found", "Patient not found");
  }

  /**
   * Staff register anyone (patient.create). A patient account registers itself (first time) or a
   * family member who shares its verified mobile; the record is linked to the account.
   */
  async register(req: FastifyRequest, auth: AuthContext, input: PatientInput) {
    const isStaff = auth.permissions.has("patient.create");
    if (!isStaff) {
      if (!auth.roles.includes("patient")) throw new ApiError("forbidden", "Not allowed");
      const me = await this.deps.db.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { mobile: true, patientId: true } });
      if (!me.mobile || me.mobile !== input.mobile) throw new ApiError("validation_failed", "Use the mobile number you signed in with");
    }
    const p = await this.deps.db.$transaction(async (tx) => {
      const created = await createPatientTx(tx, this.deps, req, { ...input, confirmNotDuplicate: isStaff ? input.confirmNotDuplicate : false });
      if (!isStaff) {
        const me = await tx.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { patientId: true } });
        if (!me.patientId) await tx.user.update({ where: { id: auth.userId }, data: { patientId: created.id } });
        else await tx.familyLink.create({ data: { ownerPatientId: me.patientId, memberPatientId: created.id, relation: "other" } });
      }
      return created;
    });
    return patientOut(p);
  }

  async search(q: { cursor?: string; limit: number; q?: string; mobile?: string }) {
    const c = decodeCursor(q.cursor);
    const term = q.q?.trim();
    const where: Prisma.PatientWhereInput = {
      AND: [
        afterCursor(c),
        { erasedAt: null },
        q.mobile ? { mobile: q.mobile } : {},
        term ? { OR: [{ uhid: term.toUpperCase() }, { mobile: term.replace(/\D/g, "").slice(-10) || "x" }, { name: { contains: term, mode: "insensitive" } }] } : {},
      ],
    };
    const rows = await this.deps.db.patient.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows, q.limit);
    return { items: page.rows.map(patientOut), nextCursor: page.nextCursor };
  }

  async get(auth: AuthContext, id: string) {
    await this.assertCanRead(auth, id);
    const p = await this.deps.db.patient.findUnique({ where: { id } });
    if (!p || p.erasedAt) throw new ApiError("not_found", "Patient not found");
    return patientOut(p);
  }

  async update(req: FastifyRequest, auth: AuthContext, id: string, patch: Partial<PatientInput>) {
    await this.assertCanWrite(auth, id);
    const before = await this.deps.db.patient.findUnique({ where: { id } });
    if (!before || before.erasedAt) throw new ApiError("not_found", "Patient not found");
    if (!auth.permissions.has("patient.create") && patch.mobile && patch.mobile !== before.mobile) throw new ApiError("forbidden", "The mobile number can only be changed at the counter");
    // Only the fields the request contains are written; everything else stays exactly as stored.
    const map: Record<string, (v: unknown) => unknown> = { dob: (v) => (v ? new Date(`${v as string}T00:00:00Z`) : null) };
    const changes: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || k === "confirmNotDuplicate") continue;
      changes[k] = map[k] ? map[k]!(v) : v;
    }
    const p = await this.deps.db.$transaction(async (tx) => {
      const u = await tx.patient.update({ where: { id }, data: changes as Prisma.PatientUpdateInput });      await writeAudit(tx, metaOf(req), { action: "patient.update", entity: "Patient", entityId: id, before: snapshot(patientOut(before)), after: snapshot(patientOut(u)) });
      return u;
    });
    return patientOut(p);
  }

  // ------------------------------------------------------------ family

  async family(auth: AuthContext, id: string) {
    await this.assertCanRead(auth, id);
    const links = await this.deps.db.familyLink.findMany({ where: { ownerPatientId: id }, include: { member: true } });
    return { items: links.filter((l) => !l.member.erasedAt).map((l) => ({ relation: l.relation, patient: patientOut(l.member) })) };
  }

  async link(req: FastifyRequest, auth: AuthContext, ownerId: string, memberId: string, relation: Prisma.FamilyLinkCreateInput["relation"]) {
    await this.assertCanWrite(auth, ownerId);
    if (ownerId === memberId) throw new ApiError("validation_failed", "A patient cannot be their own family member");
    const [owner, member] = await Promise.all([this.deps.db.patient.findUnique({ where: { id: ownerId } }), this.deps.db.patient.findUnique({ where: { id: memberId } })]);
    if (!owner || !member) throw new ApiError("not_found", "Patient not found");
    // Patients may only link records that share their verified mobile (a family phone); staff link anyone.
    if (!auth.permissions.has("patient.create") && member.mobile !== owner.mobile) throw new ApiError("not_found", "Patient not found");
    try {
      await this.deps.db.$transaction(async (tx) => {
        await tx.familyLink.create({ data: { ownerPatientId: ownerId, memberPatientId: memberId, relation } });
        await writeAudit(tx, metaOf(req), { action: "patient.family.link", entity: "Patient", entityId: ownerId, after: snapshot({ memberPatientId: memberId, relation }) });
      });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ApiError("conflict", "Already linked");
      throw e;
    }
    return this.family(auth, ownerId);
  }

  // ------------------------------------------------------------ consents

  async consents(auth: AuthContext, id: string) {
    await this.assertCanRead(auth, id);
    const rows = await this.deps.db.consent.findMany({ where: { patientId: id }, orderBy: [{ purpose: "asc" }, { givenAt: "desc" }] });
    return { items: rows.map((c) => ({ id: c.id, purpose: c.purpose, textVersion: c.textVersion, locale: c.locale, channel: c.channel, givenAt: c.givenAt.toISOString(), withdrawnAt: c.withdrawnAt?.toISOString() ?? null, active: c.active === true })) };
  }

  /** Gives consent for a purpose with the exact notice version shown. A previous active consent for the purpose is closed first. */
  async giveConsent(req: FastifyRequest, auth: AuthContext, id: string, c: { purpose: ConsentPurpose; textVersion: string; locale: "te" | "en"; channel: Prisma.ConsentCreateInput["channel"] }) {
    await this.assertCanWrite(auth, id);
    if (!CONSENT_TEXTS[c.purpose]?.[c.textVersion]) throw new ApiError("validation_failed", "Unknown notice version for this purpose");
    await this.deps.db.$transaction(async (tx) => {
      await tx.consent.updateMany({ where: { patientId: id, purpose: c.purpose, active: true }, data: { active: null, withdrawnAt: this.deps.now() } });
      const row = await tx.consent.create({ data: { patientId: id, purpose: c.purpose, textVersion: c.textVersion, locale: c.locale, channel: c.channel, givenAt: this.deps.now(), ip: req.ip } });
      await writeAudit(tx, metaOf(req), { action: "patient.consent.give", entity: "Consent", entityId: row.id, after: snapshot({ patientId: id, purpose: c.purpose, textVersion: c.textVersion, channel: c.channel }) });
      await emitEvent(tx, "patient.consent.changed", { type: "Patient", id }, { patientId: id, purpose: c.purpose, active: true, textVersion: c.textVersion });
    });
    return this.consents(auth, id);
  }

  async withdrawConsent(req: FastifyRequest, auth: AuthContext, id: string, purpose: ConsentPurpose) {
    await this.assertCanWrite(auth, id);
    await this.deps.db.$transaction(async (tx) => {
      const cur = await tx.consent.findFirst({ where: { patientId: id, purpose, active: true } });
      if (!cur) throw new ApiError("not_found", "No active consent for this purpose");
      await tx.consent.update({ where: { id: cur.id }, data: { active: null, withdrawnAt: this.deps.now() } });
      await writeAudit(tx, metaOf(req), { action: "patient.consent.withdraw", entity: "Consent", entityId: cur.id, after: snapshot({ patientId: id, purpose }) });
      await emitEvent(tx, "patient.consent.changed", { type: "Patient", id }, { patientId: id, purpose, active: false, textVersion: cur.textVersion });
    });
    return this.consents(auth, id);
  }
}
