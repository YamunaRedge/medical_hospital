import { randomUUID } from "node:crypto";
import type { Request, Router } from "express";
import { Router as createRouter } from "express";
import { z, ZodError } from "zod";
import type { DatabaseConnection, PgConnection } from "../database/connection.ts";
import type { ExpressEnv } from "../config/env.ts";
import { withTransaction } from "../database/transaction.ts";
import { validateRequest } from "../middleware/validateRequest.ts";
import { ApiError } from "../utils/ApiError.ts";
import { asyncHandler } from "../utils/asyncHandler.ts";
import { loadIdentity, verifyAccess } from "./express-auth.ts";

interface Identity {
  userId: string;
  patientId: string | null;
  roles: string[];
  permissions: Set<string>;
}

const CONSENT_NOTICE_VERSIONS: Record<string, readonly string[]> = {
  treatment: ["treatment.v1"],
  communication_whatsapp: ["communication_whatsapp.v1"],
  communication_sms: ["communication_sms.v1"],
  marketing: ["marketing.v1"],
  referral_status_sharing: ["referral_status_sharing.v1"],
  testimonial: ["testimonial.v1"],
  photo: ["photo.v1"],
  research: ["research.v1"],
  data_processing: ["data_processing.v1"],
};

function cookies(req: Request): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

async function patientIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<Identity> {
  const parsed = cookies(req);
  const payload = verifyAccess(env, parsed.nmh_at_portal_patient ?? "");
  if (!payload?.sub || !payload.sid) throw new ApiError("session_expired", "Patient session expired");
  const session = await db.query<{ id: string }>(
    `select id from "Session" where id=$1 and "userId"=$2 and portal='portal_patient'
     and "revokedAt" is null and "expiresAt" > now() limit 1`,
    [String(payload.sid), String(payload.sub)],
  );
  if (!session.rows.length) throw new ApiError("session_expired", "Patient session expired");
  const identity = await loadIdentity(db, String(payload.sub));
  if (!identity?.user || identity.user.status !== "active" || !identity.roles.includes("patient")) {
    throw new ApiError("forbidden", "This account cannot use patient services");
  }
  return { userId: String(payload.sub), patientId: identity.user.patientId, roles: identity.roles, permissions: new Set(identity.permissions) };
}

async function staffIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<Identity | null> {
  const parsed = cookies(req);
  for (const [name, token] of Object.entries(parsed)) {
    if (!name.startsWith("nmh_at_")) continue;
    const payload = verifyAccess(env, token);
    if (!payload?.sub || !payload.sid) continue;
    const portal = String(payload.portal ?? name.replace("nmh_at_", ""));
    const session = await db.query<{ id: string }>(
      `select id from "Session" where id=$1 and "userId"=$2 and portal=$3
       and "revokedAt" is null and "expiresAt" > now() limit 1`,
      [String(payload.sid), String(payload.sub), portal],
    );
    if (!session.rows.length) continue;
    const identity = await loadIdentity(db, String(payload.sub));
    if (!identity?.user || identity.user.status !== "active") continue;
    if (identity.roles.includes("patient")) continue;
    return { userId: String(payload.sub), patientId: identity.user.patientId, roles: identity.roles, permissions: new Set(identity.permissions) };
  }
  return null;
}

async function callerIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<Identity> {
  const patient = await (async () => {
    try { return await patientIdentity(db, env, req); } catch (error) {
      if (error instanceof ApiError && (error.code === "session_expired" || error.code === "forbidden")) return null;
      throw error;
    }
  })();
  if (patient) return patient;
  const staff = await staffIdentity(db, env, req);
  if (staff) return staff;
  throw new ApiError("session_expired", "Authentication required");
}

async function canViewPatient(db: DatabaseConnection, identity: Identity, patientId: string): Promise<boolean> {
  if (identity.permissions.has("patient.read")) return true;
  if (!identity.patientId) return false;
  if (identity.patientId === patientId) return true;
  const family = await db.query<{ id: string }>(
    `select id from "FamilyLink"
     where "ownerPatientId"=$1 and "memberPatientId"=$2 limit 1`,
    [identity.patientId, patientId],
  );
  return family.rows.length === 1;
}

function patientOut(row: Record<string, unknown>) {
  return {
    id: row.id,
    uhid: row.uhid,
    name: row.name,
    nameTe: row.nameTe ?? null,
    dob: row.dob instanceof Date ? row.dob.toISOString().slice(0, 10) : row.dob ?? null,
    ageYears: row.ageYears ?? null,
    gender: row.gender,
    mobile: row.mobile ?? null,
    villageTown: row.villageTown ?? null,
    district: row.district ?? null,
    preferredLocale: row.preferredLocale,
    mergedIntoId: row.mergedIntoId ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
  };
}

const patientWriteSchema = z.object({
  name: z.string().trim().min(2).max(120),
  nameTe: z.string().trim().min(1).max(120).nullish(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  ageYears: z.number().int().min(0).max(130).nullish(),
  gender: z.enum(["male", "female", "other", "unspecified"]).default("unspecified"),
  mobile: z.string().regex(/^[6-9]\d{9}$/).optional(),
  altMobile: z.string().regex(/^[6-9]\d{9}$/).nullish(),
  email: z.string().trim().toLowerCase().email().max(254).nullish(),
  addressLine: z.string().trim().max(300).nullish(),
  villageTown: z.string().trim().max(120).nullish(),
  district: z.string().trim().max(120).nullish(),
  pincode: z.string().regex(/^\d{6}$/).nullish(),
  preferredLocale: z.enum(["te", "en"]).default("te"),
  confirmNotDuplicate: z.boolean().default(false),
}).strict();

const patientUpdateSchema = patientWriteSchema.omit({ mobile: true, confirmNotDuplicate: true }).partial().strict();

export function createExpressPatientRoutes(db: DatabaseConnection, env: ExpressEnv): Router {
  const router = createRouter();

  router.post("/patients", asyncHandler(async (req, res) => {
    let body;
    try { body = patientWriteSchema.parse(req.body); } catch (error) {
      if (error instanceof ZodError) throw new ApiError("validation_failed", "Request validation failed", error.issues);
      throw error;
    }
    const identity = await callerIdentity(db, env, req);
    const isStaff = identity.roles.some((role) => role !== "patient");
    if (isStaff && !identity.permissions.has("patient.create")) {
      throw new ApiError("forbidden", "Patient registration permission is required");
    }
    if (!isStaff && identity.patientId) {
      const existing = await db.query<Record<string, unknown>>(
        `select id,uhid,name,"nameTe",dob,"ageYears",gender,mobile,"villageTown",district,"preferredLocale","mergedIntoId","createdAt"
         from "Patient" where id=$1 and "erasedAt" is null limit 1`,
        [identity.patientId],
      );
      if (existing.rows[0]) {
        res.status(200).json(patientOut(existing.rows[0]!));
        return;
      }
    }

    let mobile = body.mobile;
    if (!mobile) {
      if (!identity.patientId) {
        const user = await db.query<{ mobile: string | null }>(`select mobile from "User" where id=$1 limit 1`, [identity.userId]);
        mobile = user.rows[0]?.mobile ?? undefined;
      }
    }
    if (!mobile) throw new ApiError("validation_failed", "A verified Indian mobile number is required");

    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const result = await withTransaction(pool, async (client) => {
      const duplicate = await client.query<{ id: string; uhid: string; name: string; mobile: string | null; dob: Date | null }>(
        `select id,uhid,name,mobile,dob from "Patient"
         where "erasedAt" is null
           and (mobile=$1 or (name % $2))
         order by greatest(
           case when mobile=$1 then 1 else 0 end,
           similarity(name,$2)
         ) desc
         limit 5`,
        [mobile, body.name],
      );
      if (duplicate.rows.length && !body.confirmNotDuplicate) {
        throw new ApiError("duplicate_suspected", "A similar patient record already exists", {
          candidates: duplicate.rows.map((row) => ({
            id: row.id,
            uhid: row.uhid,
            name: row.name,
            dob: row.dob?.toISOString().slice(0, 10) ?? null,
            similarity: row.mobile === mobile ? 1 : 0.8,
          })),
        });
      }

      await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`uhid:${new Date().getUTCFullYear()}`]);
      const year = new Date().getUTCFullYear();
      const count = await client.query<{ n: number }>(
        `select count(*)::int n from "Patient" where uhid like $1`,
        [`NMH-${year}-%`],
      );
      const uhid = `NMH-${year}-${String((count.rows[0]?.n ?? 0) + 1).padStart(6, "0")}`;
      const created = await client.query<Record<string, unknown>>(
        `insert into "Patient"
         ("id","uhid","name","nameTe","dob","ageYears","gender","mobile","altMobile","email","addressLine","villageTown","district","pincode","preferredLocale","mock","createdAt","updatedAt")
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,false,now(),now())
         returning id,uhid,name,"nameTe",dob,"ageYears",gender,mobile,"villageTown",district,"preferredLocale","mergedIntoId","createdAt"`,
        [randomUUID(), uhid, body.name, body.nameTe ?? null, body.dob ?? null, body.ageYears ?? null,
          body.gender, mobile, body.altMobile ?? null, body.email ?? null, body.addressLine ?? null,
          body.villageTown ?? null, body.district ?? null, body.pincode ?? null, body.preferredLocale],
      );
      await client.query(`update "User" set "patientId"=$2,"updatedAt"=now() where id=$1`, [identity.userId, created.rows[0]!.id]);
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'patient.create','Patient',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? "patient", created.rows[0]!.id,
          JSON.stringify({ uhid, name: body.name }), req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return patientOut(created.rows[0]!);
    });
    res.status(201).json(result);
  }));

  router.get("/patients", validateRequest({
    query: z.object({
      q: z.string().trim().min(2).max(100).optional(),
      mobile: z.string().regex(/^[6-9]\d{9}$/).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      cursor: z.string().max(200).optional(),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    if (!identity.permissions.has("patient.read")) throw new ApiError("forbidden", "Patient read permission is required");
    const limit = Number(req.query.limit ?? 20);
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : null;
    const q = typeof req.query.q === "string" ? req.query.q : null;
    const mobile = typeof req.query.mobile === "string" ? req.query.mobile : null;
    const rows = await db.query<Record<string, unknown>>(
      `select id,uhid,name,"nameTe",dob,"ageYears",gender,mobile,"villageTown",district,"preferredLocale","mergedIntoId","createdAt"
       from "Patient"
       where "erasedAt" is null
         and ($1::text is null or name ilike '%' || $1 || '%' or uhid ilike '%' || $1 || '%' or mobile ilike '%' || $1 || '%')
         and ($2::text is null or mobile=$2)
         and ($3::text is null or id>$3)
       order by id asc
       limit $4`,
      [q, mobile, cursor, limit + 1],
    );
    const hasMore = rows.rows.length > limit;
    const items = rows.rows.slice(0, limit).map(patientOut);
    res.status(200).json({ items, nextCursor: hasMore ? String(items.at(-1)?.id ?? "") : null });
  }));

  router.get("/patients/:id", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (!(await canViewPatient(db, identity, patientId))) throw new ApiError("not_found", "Patient not found");
    const row = await db.query<Record<string, unknown>>(
      `select id,uhid,name,"nameTe",dob,"ageYears",gender,mobile,"villageTown",district,"preferredLocale","mergedIntoId","createdAt"
       from "Patient" where id=$1 and "erasedAt" is null limit 1`,
      [patientId],
    );
    if (!row.rows[0]) throw new ApiError("not_found", "Patient not found");
    res.status(200).json(patientOut(row.rows[0]!));
  }));

  router.patch("/patients/:id", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: patientUpdateSchema,
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (!(await canViewPatient(db, identity, patientId))) throw new ApiError("not_found", "Patient not found");
    if (identity.patientId !== patientId && !identity.permissions.has("patient.read")) {
      throw new ApiError("forbidden", "Patient update permission is required");
    }
    const body = req.body as Record<string, unknown>;
    const keys = Object.keys(body);
    if (!keys.length) throw new ApiError("bad_request", "No patient fields supplied");
    const columns: Record<string, string> = {
      name: "name", nameTe: "nameTe", dob: "dob", ageYears: "ageYears", gender: "gender",
      altMobile: "altMobile", email: "email", addressLine: "addressLine", villageTown: "villageTown",
      district: "district", pincode: "pincode", preferredLocale: "preferredLocale",
    };
    const assignments: string[] = [];
    const values: unknown[] = [patientId];
    for (const key of keys) {
      if (!columns[key]) continue;
      values.push(body[key] ?? null);
      assignments.push(`"${columns[key]}"=$${values.length}`);
    }
    if (!assignments.length) throw new ApiError("bad_request", "No supported patient fields supplied");
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const updated = await withTransaction(pool, async (client) => {
      const before = await client.query<Record<string, unknown>>(`select * from "Patient" where id=$1 and "erasedAt" is null limit 1`, [patientId]);
      if (!before.rows[0]) throw new ApiError("not_found", "Patient not found");
      const row = await client.query<Record<string, unknown>>(
        `update "Patient" set ${assignments.join(",")},"updatedAt"=now() where id=$1
         returning id,uhid,name,"nameTe",dob,"ageYears",gender,mobile,"villageTown",district,"preferredLocale","mergedIntoId","createdAt"`,
        values,
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","before","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'patient.update','Patient',$3,$4::jsonb,$5::jsonb,$6,$7,$8,false,now())`,
        [identity.userId, identity.roles[0] ?? "patient", patientId,
          JSON.stringify({ name: before.rows[0].name, preferredLocale: before.rows[0].preferredLocale }),
          JSON.stringify(body), req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return patientOut(row.rows[0]!);
    });
    res.status(200).json(updated);
  }));

  router.get("/patients/:id/family", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (!(await canViewPatient(db, identity, patientId))) throw new ApiError("not_found", "Patient not found");
    const rows = await db.query<Record<string, unknown>>(
      `select fl.relation,p.id,p.uhid,p.name,p."nameTe",p.dob,p."ageYears",p.gender,p.mobile,
              p."villageTown",p.district,p."preferredLocale",p."mergedIntoId",p."createdAt"
       from "FamilyLink" fl join "Patient" p on p.id=fl."memberPatientId"
       where fl."ownerPatientId"=$1 and p."erasedAt" is null
       order by fl."createdAt" asc`,
      [patientId],
    );
    res.status(200).json({
      items: rows.rows.map((row) => ({
        relation: row.relation,
        patient: patientOut(row),
      })),
    });
  }));

  router.post("/patients/:id/family", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({
      memberPatientId: z.string().min(1).max(80),
      relation: z.enum(["spouse", "child", "parent", "sibling", "other"]),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (identity.patientId !== patientId && !identity.permissions.has("patient.read")) {
      throw new ApiError("not_found", "Patient not found");
    }
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    await withTransaction(pool, async (client) => {
      if (req.body.memberPatientId === patientId) throw new ApiError("validation_failed", "A patient cannot be linked to themselves");
      const member = await client.query<{ id: string }>(
        `select id from "Patient" where id=$1 and "erasedAt" is null and "mergedIntoId" is null limit 1`,
        [req.body.memberPatientId],
      );
      if (!member.rows.length) throw new ApiError("not_found", "Family member not found");
      await client.query(
        `insert into "FamilyLink" ("id","ownerPatientId","memberPatientId","relation","createdAt","mock")
         values ($1,$2,$3,$4,now(),false)
         on conflict ("ownerPatientId","memberPatientId") do update set relation=excluded.relation`,
        [randomUUID(), patientId, req.body.memberPatientId, req.body.relation],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'patient.family.link','FamilyLink',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? "patient", req.body.memberPatientId,
          JSON.stringify({ ownerPatientId: patientId, memberPatientId: req.body.memberPatientId, relation: req.body.relation }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
    });
    res.status(200).json({ status: "linked" });
  }));

  router.delete("/patients/:id/family/:memberId", validateRequest({
    params: z.object({ id: z.string().min(1).max(80), memberId: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (identity.patientId !== patientId && !identity.permissions.has("patient.read")) {
      throw new ApiError("not_found", "Patient not found");
    }
    const deleted = await db.query(
      `delete from "FamilyLink" where "ownerPatientId"=$1 and "memberPatientId"=$2`,
      [patientId, req.params.memberId],
    );
    if (deleted.rowCount !== 1) throw new ApiError("not_found", "Family link not found");
    await db.query(
      `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","before","ip","userAgent","requestId","mock","createdAt")
       values ($1,$2,'patient.family.unlink','FamilyLink',$3,$4::jsonb,$5,$6,$7,false,now())`,
      [identity.userId, identity.roles[0] ?? "patient", req.params.memberId,
        JSON.stringify({ ownerPatientId: patientId, memberPatientId: req.params.memberId }),
        req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
    );
    res.status(200).json({ status: "unlinked" });
  }));

  router.get("/patients/:id/consents", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (!(await canViewPatient(db, identity, patientId))) throw new ApiError("not_found", "Patient not found");
    const rows = await db.query<Record<string, unknown>>(
      `select id,purpose,"textVersion",locale,channel,"givenAt","withdrawnAt",active
       from "Consent" where "patientId"=$1 order by "givenAt" desc`,
      [patientId],
    );
    res.status(200).json({
      items: rows.rows.map((row) => ({
        id: row.id,
        purpose: row.purpose,
        textVersion: row.textVersion,
        locale: row.locale,
        channel: row.channel,
        givenAt: row.givenAt instanceof Date ? row.givenAt.toISOString() : row.givenAt,
        withdrawnAt: row.withdrawnAt instanceof Date ? row.withdrawnAt.toISOString() : row.withdrawnAt ?? null,
        active: row.active === true,
      })),
    });
  }));

  router.post("/patients/:id/consents", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({
      purpose: z.enum(["treatment","communication_whatsapp","communication_sms","marketing","referral_status_sharing","testimonial","photo","research","data_processing"]),
      textVersion: z.string().regex(/^[a-z_]+\.v\d+$/),
      locale: z.enum(["te", "en"]),
      channel: z.enum(["web","portal","counter","phone","whatsapp","sms","qr","email","push"]),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (identity.patientId !== patientId && !identity.permissions.has("patient.read")) {
      throw new ApiError("not_found", "Patient not found");
    }
    if (!CONSENT_NOTICE_VERSIONS[req.body.purpose]?.includes(req.body.textVersion)) {
      throw new ApiError("validation_failed", "Unknown notice version for this consent purpose");
    }
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    await withTransaction(pool, async (client) => {
      await client.query(
        `update "Consent" set active=null,"withdrawnAt"=now()
         where "patientId"=$1 and purpose=$2 and active=true`,
        [patientId, req.body.purpose],
      );
      await client.query(
        `insert into "Consent" ("id","patientId",purpose,"textVersion",locale,channel,"givenAt","withdrawnAt",active,"ip","mock")
         values ($1,$2,$3,$4,$5,$6,now(),null,true,$7,false)`,
        [randomUUID(), patientId, req.body.purpose, req.body.textVersion, req.body.locale, req.body.channel, req.ip],
      );
    });
    res.status(201).json({ status: "recorded" });
  }));

  router.post("/patients/:id/consents/:purpose/withdraw", validateRequest({
    params: z.object({
      id: z.string().min(1).max(80),
      purpose: z.enum(["treatment","communication_whatsapp","communication_sms","marketing","referral_status_sharing","testimonial","photo","research","data_processing"]),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (identity.patientId !== patientId && !identity.permissions.has("patient.read")) {
      throw new ApiError("not_found", "Patient not found");
    }
    const updated = await db.query(
      `update "Consent" set active=null,"withdrawnAt"=now()
       where "patientId"=$1 and purpose=$2 and active=true`,
      [patientId, req.params.purpose],
    );
    if (updated.rowCount !== 1) throw new ApiError("not_found", "Active consent not found");
    res.status(200).json({ status: "withdrawn" });
  }));

  router.get("/patients/:id/history", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.string().max(200).optional() }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const patientId = String(req.params.id);
    if (!(await canViewPatient(db, identity, patientId))) throw new ApiError("not_found", "Patient not found");
    const limit = Number(req.query.limit ?? 50);
    const [appointments, consents, family, queue, dataRequests, visits] = await Promise.all([
      db.query<{ id: string; createdAt: Date; kind: string }>(
        `select id,"createdAt",'appointment' as kind from "Appointment" where "patientId"=$1 order by "createdAt" desc limit $2`,
        [patientId, limit],
      ),
      db.query<{ id: string; createdAt: Date; kind: string }>(
        `select id,"givenAt" as "createdAt",'consent' as kind from "Consent" where "patientId"=$1 order by "givenAt" desc limit $2`,
        [patientId, limit],
      ),
      db.query<{ id: string; createdAt: Date; kind: string }>(
        `select id,"createdAt",'family' as kind from "FamilyLink" where "ownerPatientId"=$1 order by "createdAt" desc limit $2`,
        [patientId, limit],
      ),
      db.query<{ id: string; createdAt: Date; kind: string }>(
        `select id,"issuedAt" as "createdAt",'queue' as kind from "QueueToken" where "patientId"=$1 order by "issuedAt" desc limit $2`,
        [patientId, limit],
      ),
      db.query<{ id: string; createdAt: Date; kind: string }>(
        `select id,"createdAt",'data_request' as kind from "DataRequest" where "patientId"=$1 order by "createdAt" desc limit $2`,
        [patientId, limit],
      ),
      db.query<{ id: string; createdAt: Date; kind: string }>(
        `select id,"createdAt",'visit' as kind from "Visit" where "patientId"=$1 order by "createdAt" desc limit $2`,
        [patientId, limit],
      ),
    ]);
    const items = [
      ...appointments.rows,
      ...consents.rows,
      ...family.rows,
      ...queue.rows,
      ...dataRequests.rows,
      ...visits.rows,
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit).map((row) => ({
      id: row.id,
      type: row.kind,
      createdAt: row.createdAt.toISOString(),
    }));
    res.status(200).json({ items, nextCursor: null });
  }));

  return router;
}
