import { createHash, randomUUID } from "node:crypto";
import type { Request, Router } from "express";
import { Router as createRouter } from "express";
import { z } from "zod";
import type { DatabaseConnection, PgConnection } from "../database/connection.ts";
import type { ExpressEnv } from "../config/env.ts";
import { withTransaction } from "../database/transaction.ts";
import { validateRequest } from "../middleware/validateRequest.ts";
import { ApiError } from "../utils/ApiError.ts";
import { asyncHandler } from "../utils/asyncHandler.ts";
import { loadIdentity, verifyAccess } from "./express-auth.ts";

interface PharmacyIdentity {
  userId: string;
  patientId: string | null;
  roles: string[];
  permissions: Set<string>;
}

function cookies(req: Request): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

async function callerIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<PharmacyIdentity> {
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
    const user = await db.query<{ patientId: string | null }>(
      `select "patientId" from "User" where id=$1 limit 1`,
      [String(payload.sub)],
    );
    return {
      userId: String(payload.sub),
      patientId: user.rows[0]?.patientId ?? identity.user.patientId,
      roles: identity.roles,
      permissions: new Set(identity.permissions),
    };
  }
  throw new ApiError("session_expired", "Authentication required");
}

async function staffIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<PharmacyIdentity> {
  const identity = await callerIdentity(db, env, req);
  if (identity.roles.includes("patient")) throw new ApiError("forbidden", "Staff access is required");
  return identity;
}

function dateOnly(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string") return value.slice(0, 10);
  return null;
}

export function createExpressPharmacyRoutes(db: DatabaseConnection, env: ExpressEnv): Router {
  const router = createRouter();

  router.get("/pharmacy/medicines", validateRequest({
    query: z.object({
      q: z.string().trim().min(1).max(80).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.order.read")) throw new ApiError("forbidden", "Pharmacy read permission is required");
    const limit = Number(req.query.limit ?? 100);
    const q = typeof req.query.q === "string" ? req.query.q : null;
    const rows = await db.query<Record<string, unknown>>(
      `select m.id,m.sku,m.slug,m."genericName",m."brandName",m."brandNameTe",m.strength,m.form,
              m."packSize",m."rxRequired",m."scheduleClass",m."hsnCode",m."gstRateBp",m."mrpPaise",
              m."reorderLevel",m.status,m."createdAt",
              coalesce((select sum(sb.qty)::int from "StockBatch" sb where sb."medicineId"=m.id and sb."expiryDate" >= current_date),0) as "onHand"
       from "Medicine" m
       where ($1::text is null or m."brandName" ilike '%' || $1 || '%' or m."brandNameTe" ilike '%' || $1 || '%' or m."genericName" ilike '%' || $1 || '%' or m.sku ilike '%' || $1 || '%')
       order by m."brandName" asc,m.id asc
       limit $2`,
      [q, limit],
    );
    res.status(200).json({ items: rows.rows });
  }));

  router.get("/pharmacy/medicines/:id/batches", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.order.read") && !identity.permissions.has("pharmacy.stock.manage")) {
      throw new ApiError("forbidden", "Pharmacy inventory read permission is required");
    }
    const medicine = await db.query<{ id: string }>(`select id from "Medicine" where id=$1 limit 1`, [req.params.id]);
    if (!medicine.rows.length) throw new ApiError("not_found", "Medicine not found");
    const batches = await db.query<Record<string, unknown>>(
      `select id,"batchNo","expiryDate",qty,"costPaise","mrpPaise","receivedAt"
       from "StockBatch" where "medicineId"=$1 order by "expiryDate" asc,"batchNo" asc`,
      [req.params.id],
    );
    res.status(200).json({
      items: batches.rows.map((row) => ({
        ...row,
        expiryDate: dateOnly(row.expiryDate),
        receivedAt: row.receivedAt instanceof Date ? row.receivedAt.toISOString() : row.receivedAt,
      })),
    });
  }));

  router.get("/pharmacy/medicines/:id/ledger", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    query: z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.order.read") && !identity.permissions.has("pharmacy.stock.manage")) {
      throw new ApiError("forbidden", "Pharmacy inventory read permission is required");
    }
    const limit = Number(req.query.limit ?? 100);
    const rows = await db.query<Record<string, unknown>>(
      `select id,"batchId",type,"qtyDelta","refType","refId",reason,"actorUserId","createdAt"
       from "StockMovement" where "medicineId"=$1
       order by "createdAt" desc,id desc limit $2`,
      [req.params.id, limit],
    );
    res.status(200).json({
      items: rows.rows.map((row) => ({
        ...row,
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      })),
    });
  }));

  router.post("/pharmacy/stock/receive", validateRequest({
    body: z.object({
      medicineId: z.string().min(1).max(80),
      batchNo: z.string().regex(/^[A-Za-z0-9-]{2,30}$/),
      expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      qty: z.number().int().min(1).max(100000),
      costPaise: z.number().int().min(0).max(2147483647),
      mrpPaise: z.number().int().min(0).max(2147483647),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.stock.manage")) throw new ApiError("forbidden", "Pharmacy stock management permission is required");
    const expiry = new Date(`${req.body.expiryDate}T00:00:00Z`);
    if (expiry <= new Date()) throw new ApiError("validation_failed", "Expired stock cannot be received");
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const batch = await withTransaction(pool, async (client) => {
      const medicine = await client.query<{ id: string }>(`select id from "Medicine" where id=$1 limit 1`, [req.body.medicineId]);
      if (!medicine.rows.length) throw new ApiError("not_found", "Medicine not found");
      await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`pharmacy:${req.body.medicineId}:${req.body.batchNo}`]);
      const existing = await client.query<{ id: string; expiryDate: Date; qty: number }>(
        `select id,"expiryDate",qty from "StockBatch" where "medicineId"=$1 and "batchNo"=$2 limit 1`,
        [req.body.medicineId, req.body.batchNo],
      );
      let row;
      if (existing.rows.length) {
        const existingRow = existing.rows[0]!;
        if (existingRow.expiryDate.toISOString().slice(0,10) !== req.body.expiryDate) {
          throw new ApiError("conflict", "This batch number exists with a different expiry date");
        }
        row = await client.query<{ id: string; batchNo: string; expiryDate: Date; qty: number }>(
          `update "StockBatch" set qty=qty+$3,"mrpPaise"=$4,"costPaise"=$5 where id=$1 returning id,"batchNo","expiryDate",qty`,
          [existingRow.id, null, req.body.qty, req.body.mrpPaise, req.body.costPaise],
        );
      } else {
        row = await client.query<{ id: string; batchNo: string; expiryDate: Date; qty: number }>(
          `insert into "StockBatch"
           ("id","medicineId","batchNo","expiryDate",qty,"costPaise","mrpPaise","receivedAt","mock")
           values ($1,$2,$3,$4::date,$5,$6,$7,now(),false)
           returning id,"batchNo","expiryDate",qty`,
          [randomUUID(), req.body.medicineId, req.body.batchNo, req.body.expiryDate,
            req.body.qty, req.body.costPaise, req.body.mrpPaise],
        );
      }
      await client.query(
        `insert into "StockMovement"
         ("id","medicineId","batchId",type,"qtyDelta","refType","reason","actorUserId","mock","createdAt")
         values ($1,$2,$3,'receive',$4,'Receipt',$5,$6,false,now())`,
        [randomUUID(), req.body.medicineId, row.rows[0]!.id, req.body.qty,
          `received batch ${req.body.batchNo}`, identity.userId],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'stock.receive','StockBatch',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, row.rows[0]!.id,
          JSON.stringify({ medicineId: req.body.medicineId, batchNo: req.body.batchNo, qty: req.body.qty }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return row.rows[0]!;
    });
    res.status(201).json({
      id: batch.id,
      batchNo: batch.batchNo,
      expiryDate: batch.expiryDate.toISOString().slice(0,10),
      qty: batch.qty,
    });
  }));

  router.post("/pharmacy/stock/adjust", validateRequest({
    body: z.object({
      batchId: z.string().min(1).max(80),
      qtyDelta: z.number().int().min(-100000).max(100000).refine((value) => value !== 0),
      reason: z.string().trim().min(1).max(200),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.stock.manage")) throw new ApiError("forbidden", "Pharmacy stock management permission is required");
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const batch = await withTransaction(pool, async (client) => {
      const locked = await client.query<{ id: string; medicineId: string; qty: number }>(
        `select id,"medicineId",qty from "StockBatch" where id=$1 for update`,
        [req.body.batchId],
      );
      if (!locked.rows.length) throw new ApiError("not_found", "Batch not found");
      const row = locked.rows[0]!;
      if (row.qty + req.body.qtyDelta < 0) {
        throw new ApiError("validation_failed", `Only ${row.qty} in this batch; stock cannot go below zero`);
      }
      const updated = await client.query<{ id: string; qty: number }>(
        `update "StockBatch" set qty=qty+$2 where id=$1 returning id,qty`,
        [row.id, req.body.qtyDelta],
      );
      await client.query(
        `insert into "StockMovement"
         ("id","medicineId","batchId",type,"qtyDelta","refType",reason,"actorUserId","mock","createdAt")
         values ($1,$2,$3,'adjust',$4,'Adjustment',$5,$6,false,now())`,
        [randomUUID(), row.medicineId, row.id, req.body.qtyDelta, req.body.reason, identity.userId],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","before","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'stock.adjust','StockBatch',$3,$4::jsonb,$5::jsonb,$6,$7,$8,false,now())`,
        [identity.userId, identity.roles[0] ?? null, row.id,
          JSON.stringify({ qty: row.qty }),
          JSON.stringify({ qty: updated.rows[0]?.qty, reason: req.body.reason }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return updated.rows[0]!;
    });
    res.status(200).json({ id: batch.id, qty: batch.qty });
  }));

  router.get("/pharmacy/prescriptions", validateRequest({
    query: z.object({
      patientId: z.string().min(1).max(80).optional(),
      visitId: z.string().min(1).max(80).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.order.read")) throw new ApiError("forbidden", "Pharmacy prescription read permission is required");
    const limit = Number(req.query.limit ?? 20);
    const values: unknown[] = [];
    const clauses = ["1=1"];
    if (req.query.patientId) { values.push(req.query.patientId); clauses.push(`rx."patientId"=$${values.length}`); }
    if (req.query.visitId) { values.push(req.query.visitId); clauses.push(`rx."visitId"=$${values.length}`); }
    values.push(limit + 1);
    const rows = await db.query<Record<string, unknown>>(
      `select rx.id,rx."visitId",rx."patientId",rx."doctorId",rx."createdAt",
              p.uhid,p.name as "patientName",d."nameEn" as "doctorName"
       from "Prescription" rx
       join "Patient" p on p.id=rx."patientId"
       left join "Doctor" d on d.id=rx."doctorId"
       where ${clauses.join(" and ")}
       order by rx."createdAt" desc,rx.id desc
       limit $${values.length}`,
      values,
    );
    res.status(200).json({
      items: rows.rows.slice(0, limit).map((row) => ({
        id: row.id,
        visitId: row.visitId,
        patientId: row.patientId,
        patientUhid: row.uhid,
        patientName: row.patientName,
        doctorId: row.doctorId,
        doctorName: row.doctorName,
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      })),
      nextCursor: null,
    });
  }));

  router.get("/pharmacy/prescriptions/:id", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const row = await db.query<Record<string, unknown>>(
      `select rx.id,rx."visitId",rx."patientId",rx."doctorId",rx."createdAt",
              p.uhid,p.name as "patientName",d."nameEn" as "doctorName"
       from "Prescription" rx
       join "Patient" p on p.id=rx."patientId"
       left join "Doctor" d on d.id=rx."doctorId"
       where rx.id=$1 limit 1`,
      [req.params.id],
    );
    if (!row.rows[0]) throw new ApiError("not_found", "Prescription not found");
    const prescription = row.rows[0];
    if (identity.roles.includes("patient")) {
      if (!identity.patientId || identity.patientId !== prescription.patientId) throw new ApiError("not_found", "Prescription not found");
    } else if (!identity.permissions.has("pharmacy.order.read") && !identity.permissions.has("pharmacy.rx.verify")) {
      throw new ApiError("forbidden", "Prescription read permission is required");
    }
    const items = await db.query<Record<string, unknown>>(
      `select pi.id,pi."medicineId",pi."freeText",pi.dose,pi.frequency,pi."durationDays",pi.quantity,
              pi."instructionsTe",pi."instructionsEn",
              m."brandName",m."brandNameTe",m.strength,m."rxRequired"
       from "PrescriptionItem" pi
       left join "Medicine" m on m.id=pi."medicineId"
       where pi."prescriptionId"=$1
       order by pi.id`,
      [req.params.id],
    );
    res.status(200).json({
      id: prescription.id,
      visitId: prescription.visitId,
      patientId: prescription.patientId,
      patientUhid: prescription.uhid,
      patientName: prescription.patientName,
      doctorId: prescription.doctorId,
      doctorName: prescription.doctorName,
      createdAt: prescription.createdAt instanceof Date ? prescription.createdAt.toISOString() : prescription.createdAt,
      items: items.rows.map((item) => ({
        id: item.id,
        medicineId: item.medicineId,
        medicineName: item.brandName ? `${item.brandName} ${item.strength}` : null,
        medicineNameTe: item.brandNameTe ? `${item.brandNameTe} ${item.strength}` : null,
        freeText: item.freeText,
        dose: item.dose,
        frequency: item.frequency,
        durationDays: item.durationDays,
        quantity: item.quantity,
        instructionsTe: item.instructionsTe,
        instructionsEn: item.instructionsEn,
      })),
    });
  }));

  router.get("/pharmacy/orders", validateRequest({
    query: z.object({
      status: z.enum(["created","rx_pending","rx_verified","rx_rejected","awaiting_payment","paid","ready","collected","cancelled","expired"]).optional(),
      patientId: z.string().min(1).max(80).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.order.read")) throw new ApiError("forbidden", "Pharmacy order read permission is required");
    const limit = Number(req.query.limit ?? 20);
    const values: unknown[] = [];
    const clauses = ["1=1"];
    if (req.query.status) { values.push(req.query.status); clauses.push(`po.status=$${values.length}`); }
    if (req.query.patientId) { values.push(req.query.patientId); clauses.push(`po."patientId"=$${values.length}`); }
    values.push(limit + 1);
    const rows = await db.query<Record<string, unknown>>(
      `select po.id,po."orderNo",po."patientId",po.source,po.status,po."prescriptionId",po."pickupCode",po."createdAt",
              p.uhid,p.name as "patientName"
       from "PharmacyOrder" po join "Patient" p on p.id=po."patientId"
       where ${clauses.join(" and ")}
       order by po."createdAt" desc,po.id desc limit $${values.length}`,
      values,
    );
    res.status(200).json({
      items: rows.rows.slice(0, limit).map((row) => ({
        id: row.id,
        orderNo: row.orderNo,
        patientId: row.patientId,
        patientUhid: row.uhid,
        patientName: row.patientName,
        source: row.source,
        status: row.status,
        prescriptionId: row.prescriptionId,
        pickupCode: null,
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      })),
      nextCursor: null,
    });
  }));

  router.post("/pharmacy/orders/:id/collect", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({ pickupCode: z.string().regex(/^[A-Z0-9]{6}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.dispense")) throw new ApiError("forbidden", "Pharmacy dispensing permission is required");
    const key = req.headers["idempotency-key"];
    if (typeof key !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) {
      throw new ApiError("bad_request", "Idempotency-Key header (8-128 characters) is required");
    }
    const requestHash = createHash("sha256").update(JSON.stringify({ id: req.params.id, pickupCode: req.body.pickupCode })).digest("hex");
    const previous = await db.query<{ requestHash: string; statusCode: number | null; responseBody: unknown }>(
      `select "requestHash","statusCode","responseBody" from "IdempotencyRecord"
       where key=$1 and route='POST /v1/pharmacy/orders/collect' and "actorKey"=$2 limit 1`,
      [key, identity.userId],
    );
    if (previous.rows.length) {
      if (previous.rows[0]!.requestHash !== requestHash) throw new ApiError("idempotency_conflict", "This Idempotency-Key was used with a different request");
      if (previous.rows[0]!.statusCode === null) throw new ApiError("conflict", "The dispensing transaction is still being processed");
      res.status(previous.rows[0]!.statusCode).setHeader("idempotent-replay", "true").json(previous.rows[0]!.responseBody);
      return;
    }
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const result = await withTransaction(pool, async (client) => {
      await client.query(
        `insert into "IdempotencyRecord" ("id","key","route","actorKey","requestHash","expiresAt")
         values ($1,$2,'POST /v1/pharmacy/orders/collect',$3,$4,$5)`,
        [randomUUID(), key, identity.userId, requestHash, new Date(Date.now() + 24 * 60 * 60 * 1000)],
      );
      const order = await client.query<{ id: string; patientId: string; status: string; pickupCode: string | null }>(
        `select id,"patientId",status,"pickupCode" from "PharmacyOrder" where id=$1 for update`,
        [req.params.id],
      );
      if (!order.rows[0]) throw new ApiError("not_found", "Pharmacy order not found");
      const row = order.rows[0];
      if (row.status !== "ready") throw new ApiError("conflict", `A ${row.status} order cannot be collected`);
      if (row.pickupCode !== req.body.pickupCode) throw new ApiError("validation_failed", "The pick-up code does not match");
      const items = await client.query<{ id: string; medicineId: string; qty: number }>(
        `select id,"medicineId",qty from "PharmacyOrderItem" where "orderId"=$1 order by "medicineId",id`,
        [req.params.id],
      );
      const medicineIds = [...new Set(items.rows.map((item) => item.medicineId))].sort();
      for (const medicineId of medicineIds) {
        const wanted = items.rows.filter((item) => item.medicineId === medicineId).reduce((sum, item) => sum + item.qty, 0);
        const batches = await client.query<{ id: string; batchNo: string; expiryDate: Date; qty: number }>(
          `select id,"batchNo","expiryDate",qty from "StockBatch"
           where "medicineId"=$1 and qty>0 and "expiryDate" >= current_date
           order by "expiryDate" asc,"batchNo" asc,id asc for update`,
          [medicineId],
        );
        let left = wanted;
        for (const batch of batches.rows) {
          if (left === 0) break;
          const take = Math.min(batch.qty, left);
          await client.query(`update "StockBatch" set qty=qty-$2 where id=$1`, [batch.id, take]);
          await client.query(
            `insert into "StockMovement"
             ("id","medicineId","batchId",type,"qtyDelta","refType","refId","actorUserId","mock","createdAt")
             values ($1,$2,$3,'sale',$4,'PharmacyOrder',$5,$6,false,now())`,
            [randomUUID(), medicineId, batch.id, -take, req.params.id, identity.userId],
          );
          left -= take;
        }
        if (left !== 0) throw new ApiError("conflict", "Not enough sellable stock for this medicine", { medicineId, remaining: left });
      }
      await client.query(
        `update "PharmacyOrder" set status='collected',"collectedAt"=now(),"updatedAt"=now()
         where id=$1 and status='ready'`,
        [req.params.id],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'pharmacy.collect','PharmacyOrder',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, req.params.id,
          JSON.stringify({ pickupCode: req.body.pickupCode, items: items.rows.length }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return { id: req.params.id, status: "collected", collectedAt: new Date().toISOString() };
    });
    await db.query(
      `update "IdempotencyRecord" set "statusCode"=200,"responseBody"=$3::jsonb
       where key=$1 and route='POST /v1/pharmacy/orders/collect' and "actorKey"=$2`,
      [key, identity.userId, JSON.stringify(result)],
    );
    res.status(200).setHeader("idempotent-replay", "false").json(result);
  }));

  router.get("/pharmacy/reports/low-stock", asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.order.read") && !identity.permissions.has("pharmacy.stock.manage")) {
      throw new ApiError("forbidden", "Pharmacy inventory read permission is required");
    }
    const rows = await db.query<Record<string, unknown>>(
      `select m.id,m.sku,m."brandName",m.strength,m."reorderLevel",
              coalesce((select sum(sb.qty)::int from "StockBatch" sb where sb."medicineId"=m.id and sb."expiryDate" >= current_date),0) as "onHand"
       from "Medicine" m where m.status='published'
       order by "onHand" asc,m."brandName" asc`,
    );
    res.status(200).json({ items: rows.rows.filter((row) => Number(row.onHand) <= Number(row.reorderLevel)) });
  }));

  router.get("/pharmacy/reports/near-expiry", validateRequest({
    query: z.object({ days: z.coerce.number().int().min(1).max(365).default(60) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("pharmacy.order.read") && !identity.permissions.has("pharmacy.stock.manage")) {
      throw new ApiError("forbidden", "Pharmacy inventory read permission is required");
    }
    const rows = await db.query<Record<string, unknown>>(
      `select sb.id as "batchId",sb."medicineId",m.sku,m."brandName",m.strength,sb."batchNo",sb."expiryDate",sb.qty
       from "StockBatch" sb join "Medicine" m on m.id=sb."medicineId"
       where sb.qty>0 and sb."expiryDate" >= current_date
         and sb."expiryDate" <= current_date+$1::int
       order by sb."expiryDate" asc`,
      [Number(req.query.days)],
    );
    res.status(200).json({ items: rows.rows });
  }));

  return router;
}
