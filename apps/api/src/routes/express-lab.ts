import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import path from "node:path";
import type { Request, Router } from "express";
import { Router as createRouter } from "express";
import { z } from "zod";
import type { DatabaseConnection, PgConnection } from "../database/connection.ts";
import type { ExpressEnv } from "../config/env.ts";
import { FieldCipher, decryptBytes, encryptBytes } from "../lib/crypto.ts";
import { storageConfig } from "../config/storage.ts";
import { withTransaction } from "../database/transaction.ts";
import { validateRequest } from "../middleware/validateRequest.ts";
import { ApiError } from "../utils/ApiError.ts";
import { asyncHandler } from "../utils/asyncHandler.ts";
import { loadIdentity, verifyAccess } from "./express-auth.ts";

interface LabIdentity {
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

async function callerIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<LabIdentity> {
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
  throw new ApiError("session_expired", "Lab access requires a live session");
}

async function staffIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<LabIdentity> {
  const identity = await callerIdentity(db, env, req);
  if (identity.roles.includes("patient")) throw new ApiError("forbidden", "Staff access is required");
  return identity;
}

async function patientIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<LabIdentity> {
  const identity = await callerIdentity(db, env, req);
  if (!identity.roles.includes("patient") || !identity.patientId) {
    throw new ApiError("forbidden", "Patient access is required");
  }
  return identity;
}

async function reachablePatientIds(db: DatabaseConnection, patientId: string): Promise<Set<string>> {
  const own = await db.query<{ id: string }>(
    `select id from "Patient" where id=$1 limit 1`,
    [patientId],
  );
  if (!own.rows.length) return new Set();
  const family = await db.query<{ memberPatientId: string }>(
    `select "memberPatientId" from "FamilyLink" where "ownerPatientId"=$1`,
    [patientId],
  );
  return new Set([patientId, ...family.rows.map((row) => row.memberPatientId)]);
}

async function loadOrder(db: DatabaseConnection, orderId: string) {
  const order = await db.query<Record<string, unknown>>(
    `select lo.id,lo."orderNo",lo."patientId",lo.source,lo.status,lo.priority,lo."slotStart",
            lo."collectedAt",lo."receivedAt",lo."resultEnteredAt",lo."verifiedAt",lo."releasedAt",
            lo."storeOrderId",lo."rxFileId",lo."createdAt",lo."updatedAt",
            p.uhid,p.name as "patientName"
     from "LabOrder" lo join "Patient" p on p.id=lo."patientId"
     where lo.id=$1 limit 1`,
    [orderId],
  );
  if (!order.rows[0]) throw new ApiError("not_found", "Lab order not found");
  const items = await db.query<Record<string, unknown>>(
    `select loi.id,loi."labTestId",loi."packageId",loi."pricePaise",loi.status,
            lt."nameTe" as "testNameTe",lt."nameEn" as "testNameEn",
            pkg."nameTe" as "packageNameTe",pkg."nameEn" as "packageNameEn"
     from "LabOrderItem" loi
     left join "LabTest" lt on lt.id=loi."labTestId"
     left join "Package" pkg on pkg.id=loi."packageId"
     where loi."labOrderId"=$1
     order by loi.id`,
    [orderId],
  );
  const samples = await db.query<Record<string, unknown>>(
    `select id,barcode,"sampleType",status,"collectedById","collectedAt","rejectedReason","createdAt"
     from "Sample" where "labOrderId"=$1 order by "createdAt" asc`,
    [orderId],
  );
  const reports = await db.query<Record<string, unknown>>(
    `select id,version,"verifiedById","verifiedAt","releasedById","releasedAt","fileId","createdAt"
     from "LabReport" where "labOrderId"=$1 order by version desc`,
    [orderId],
  );
  return { order: order.rows[0]!, items: items.rows, samples: samples.rows, reports: reports.rows };
}

function dateIso(value: unknown): string | null {
  return value instanceof Date ? value.toISOString() : typeof value === "string" ? value : null;
}

function labOut(bundle: { order: Record<string, unknown>; items: Record<string, unknown>[]; samples: Record<string, unknown>[]; reports: Record<string, unknown>[] }, includeResults: boolean, db: DatabaseConnection) {
  void db;
  const o = bundle.order;
  return {
    id: o.id,
    orderNo: o.orderNo,
    patientId: o.patientId,
    patientUhid: o.uhid,
    patientName: o.patientName,
    source: o.source,
    status: o.status,
    priority: o.priority,
    slotStart: dateIso(o.slotStart),
    rxFileId: o.rxFileId ?? null,
    storeOrderId: o.storeOrderId ?? null,
    createdAt: dateIso(o.createdAt),
    turnaround: {
      collectedAt: dateIso(o.collectedAt),
      receivedAt: dateIso(o.receivedAt),
      resultEnteredAt: dateIso(o.resultEnteredAt),
      verifiedAt: dateIso(o.verifiedAt),
      releasedAt: dateIso(o.releasedAt),
    },
    items: bundle.items.map((item) => ({
      id: item.id,
      labTestId: item.labTestId,
      packageId: item.packageId,
      nameTe: item.testNameTe ?? item.packageNameTe ?? null,
      nameEn: item.testNameEn ?? item.packageNameEn ?? null,
      pricePaise: item.pricePaise,
      status: item.status,
      values: includeResults ? null : null,
    })),
    samples: bundle.samples.map((sample) => ({
      id: sample.id,
      barcode: sample.barcode,
      sampleType: sample.sampleType,
      status: sample.status,
      collectedAt: dateIso(sample.collectedAt),
      rejectedReason: includeResults ? sample.rejectedReason ?? null : null,
    })),
    reports: bundle.reports
      .filter((report) => includeResults || report.releasedAt)
      .map((report) => ({
        id: report.id,
        version: report.version,
        verifiedAt: dateIso(report.verifiedAt),
        releasedAt: dateIso(report.releasedAt),
      })),
  };
}

function signedDownloadUrl(env: ExpressEnv, req: Request, fileId: string, userId: string) {
  if (!env.JWT_SECRET) throw new ApiError("internal_error", "Signed download URL secret is not configured");
  const exp = Math.floor(Date.now() / 1000) + 300;
  const body = Buffer.from(JSON.stringify({ u: userId, exp, fileId })).toString("base64url");
  const sig = createHmac("sha256", env.JWT_SECRET).update(body).digest("hex");
  return `/v1/files/${encodeURIComponent(fileId)}/content?u=${encodeURIComponent(userId)}&exp=${exp}&sig=${sig}`;
}

function verifySignedDownload(env: ExpressEnv, fileId: string, query: { u: string; exp: number; sig: string }) {
  if (!env.JWT_SECRET) return false;
  const body = Buffer.from(JSON.stringify({ u: query.u, exp: query.exp, fileId })).toString("base64url");
  const expected = createHmac("sha256", env.JWT_SECRET).update(body).digest("hex");
  const provided = Buffer.from(query.sig, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  return query.exp > Math.floor(Date.now() / 1000) &&
    provided.length === expectedBuffer.length &&
    timingSafeEqual(provided, expectedBuffer);
}

export function createExpressLabRoutes(db: DatabaseConnection, env: ExpressEnv): Router {
  const router = createRouter();

  router.get("/lab/orders", validateRequest({
    query: z.object({
      status: z.enum(["created","awaiting_payment","scheduled","sample_collected","processing","result_entered","verified","released","cancelled"]).optional(),
      patientId: z.string().min(1).max(80).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("labreport.read")) throw new ApiError("forbidden", "Lab report read permission is required");
    const limit = Number(req.query.limit ?? 20);
    const values: unknown[] = [];
    const clauses = ["1=1"];
    if (req.query.status) { values.push(req.query.status); clauses.push(`lo.status=$${values.length}`); }
    if (req.query.patientId) { values.push(req.query.patientId); clauses.push(`lo."patientId"=$${values.length}`); }
    values.push(limit + 1);
    const rows = await db.query<Record<string, unknown>>(
      `select lo.id,lo."orderNo",lo."patientId",lo.source,lo.status,lo.priority,lo."createdAt",
              p.uhid,p.name as "patientName"
       from "LabOrder" lo join "Patient" p on p.id=lo."patientId"
       where ${clauses.join(" and ")}
       order by lo."createdAt" desc,lo.id desc limit $${values.length}`,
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
        priority: row.priority,
        createdAt: dateIso(row.createdAt),
      })),
      nextCursor: null,
    });
  }));

  router.get("/lab/orders/:id", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const bundle = await loadOrder(db, String(req.params.id));
    if (identity.roles.includes("patient")) {
      const reachable = await reachablePatientIds(db, identity.patientId!);
      if (!reachable.has(String(bundle.order.patientId))) throw new ApiError("not_found", "Lab order not found");
    } else if (!identity.permissions.has("labreport.read")) {
      throw new ApiError("forbidden", "Lab report read permission is required");
    }
    if (identity.permissions.has("labreport.read")) {
      await db.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'lab.result.read','LabOrder',$3,$4,$5,$6,false,now())`,
        [identity.userId, identity.roles[0] ?? null, req.params.id, req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
    }
    const includeResults = identity.permissions.has("labreport.read") || bundle.order.status === "released";
    const itemValues: Map<string, unknown[]> = new Map();
    if (includeResults && bundle.items.length) {
      const itemIds = bundle.items.map((item) => String(item.id));
      const resultRows = await db.query<{ labOrderItemId: string; valuesEnc: string; keyId: string }>(
        `select distinct on ("labOrderItemId") "labOrderItemId","valuesEnc","keyId"
         from "LabResult" where "labOrderItemId"=any($1::text[]) order by "labOrderItemId","enteredAt" desc`,
        [itemIds],
      );
      if (env.FIELD_ENCRYPTION_KEY && env.FIELD_ENCRYPTION_KEY_ID) {
        const cipher = new FieldCipher(env.FIELD_ENCRYPTION_KEY_ID, { [env.FIELD_ENCRYPTION_KEY_ID]: env.FIELD_ENCRYPTION_KEY });
        for (const result of resultRows.rows) {
          try {
            itemValues.set(result.labOrderItemId, JSON.parse(cipher.decrypt(result.valuesEnc, `LabResult:${result.labOrderItemId}`)) as unknown[]);
          } catch {
            itemValues.set(result.labOrderItemId, null as unknown as unknown[]);
          }
        }
      }
    }
    const out = labOut(bundle, includeResults, db) as unknown as { items: Array<Record<string, unknown>> };
    out.items = out.items.map((item) => ({
      ...item,
      values: itemValues.get(String(item.id)) ?? null,
    }));
    res.status(200).json(out);
  }));

  router.post("/lab/orders/:id/samples", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({
      sampleType: z.string().trim().min(1).max(60),
      barcode: z.string().regex(/^[A-Z0-9-]{6,32}$/).optional(),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("lab.sample.collect")) throw new ApiError("forbidden", "Lab sample collection permission is required");
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const sample = await withTransaction(pool, async (client) => {
      const order = await client.query<{ id: string; orderNo: string; status: string }>(
        `select id,"orderNo",status from "LabOrder" where id=$1 limit 1`,
        [req.params.id],
      );
      if (!order.rows[0]) throw new ApiError("not_found", "Lab order not found");
      if (!["created","scheduled","sample_collected"].includes(order.rows[0].status)) {
        throw new ApiError("conflict", `No sample can be collected for a ${order.rows[0].status} order`);
      }
      const barcode = req.body.barcode ?? `S${order.rows[0].orderNo.slice(-6)}${randomBytes(2).toString("hex").toUpperCase()}`;
      let row;
      try {
        row = await client.query<{ id: string; barcode: string; status: string }>(
          `insert into "Sample" ("id",barcode,"labOrderId","sampleType",status,"collectedById","collectedAt","createdAt")
           values ($1,$2,$3,$4,'collected',$5,now(),now()) returning id,barcode,status`,
          [randomUUID(), barcode, req.params.id, req.body.sampleType, identity.userId],
        );
      } catch (error) {
        if ((error as { code?: string }).code === "23505") throw new ApiError("conflict", "This sample barcode is already used");
        throw error;
      }
      await client.query(
        `update "LabOrder" set status='sample_collected',"collectedAt"=now(),"updatedAt"=now() where id=$1`,
        [req.params.id],
      );
      await client.query(
        `update "LabOrderItem" set status='in_progress' where "labOrderId"=$1 and status='pending'`,
        [req.params.id],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'lab.sample.collect','Sample',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, row.rows[0]!.id,
          JSON.stringify({ labOrderId: req.params.id, barcode, sampleType: req.body.sampleType }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return row.rows[0]!;
    });
    res.status(201).json(sample);
  }));

  router.post("/lab/orders/:id/results", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({
      items: z.array(z.object({
        labOrderItemId: z.string().min(1).max(80),
        values: z.array(z.object({
          name: z.string().trim().min(1).max(100),
          value: z.string().trim().min(1).max(100),
          unit: z.string().trim().max(30).nullish(),
          refRange: z.string().trim().max(60).nullish(),
          flag: z.enum(["normal","low","high","critical"]).optional(),
        }).strict()).min(1).max(100),
      }).strict()).min(1).max(50),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("lab.result.enter")) throw new ApiError("forbidden", "Lab result entry permission is required");
    const cipher = env.FIELD_ENCRYPTION_KEY && env.FIELD_ENCRYPTION_KEY_ID
      ? new FieldCipher(env.FIELD_ENCRYPTION_KEY_ID, { [env.FIELD_ENCRYPTION_KEY_ID]: env.FIELD_ENCRYPTION_KEY })
      : null;
    if (!cipher) throw new ApiError("internal_error", "Lab result encryption is not configured");
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    await withTransaction(pool, async (client) => {
      const order = await client.query<{ status: string }>(`select status from "LabOrder" where id=$1 limit 1`, [req.params.id]);
      if (!order.rows[0]) throw new ApiError("not_found", "Lab order not found");
      if (!["sample_collected","processing","result_entered"].includes(order.rows[0].status)) {
        throw new ApiError("conflict", `Results cannot be entered for a ${order.rows[0].status} order`);
      }
      for (const item of req.body.items) {
        const owned = await client.query<{ id: string }>(
          `select id from "LabOrderItem" where id=$1 and "labOrderId"=$2 limit 1`,
          [item.labOrderItemId, req.params.id],
        );
        if (!owned.rows.length) throw new ApiError("validation_failed", "An item does not belong to this order");
        await client.query(
          `insert into "LabResult"
           ("id","labOrderItemId","valuesEnc","keyId","mock","enteredById","enteredAt")
           values ($1,$2,$3,$4,false,$5,now())`,
          [randomUUID(), item.labOrderItemId,
            cipher.encrypt(JSON.stringify(item.values), `LabResult:${item.labOrderItemId}`),
            cipher.keyId, identity.userId],
        );
        await client.query(
          `update "LabOrderItem" set status='done' where id=$1`,
          [item.labOrderItemId],
        );
      }
      const pending = await client.query<{ count: number }>(
        `select count(*)::int count from "LabOrderItem"
         where "labOrderId"=$1 and status not in ('done','cancelled')`,
        [req.params.id],
      );
      await client.query(
        `update "LabOrder"
         set status=$2,"resultEnteredAt"=now(),"updatedAt"=now()
         where id=$1`,
        [req.params.id, (pending.rows[0]?.count ?? 0) === 0 ? "result_entered" : "processing"],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'lab.result.enter','LabOrder',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, req.params.id,
          JSON.stringify({ items: req.body.items.length }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
    });
    const bundle = await loadOrder(db, String(req.params.id));
    res.status(200).json(labOut(bundle, true, db));
  }));

  router.post("/lab/orders/:id/report", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({ fileId: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("lab.result.enter")) throw new ApiError("forbidden", "Lab result entry permission is required");
    const bundle = await loadOrder(db, String(req.params.id));
    if (!["result_entered","verified","released"].includes(String(bundle.order.status))) {
      throw new ApiError("conflict", "Enter the results before attaching the report");
    }
    const file = await db.query<{
      id: string; bucket: string; key: string; mime: string; purpose: string;
      ownerUserId: string | null; uploadedAt: Date | null; deletedAt: Date | null; encrypted: boolean;
    }>(
      `select id,bucket,key,mime,purpose,"ownerUserId","uploadedAt","deletedAt",encrypted
       from "FileObject" where id=$1 limit 1`,
      [req.body.fileId],
    );
    const row = file.rows[0];
    if (!row || row.deletedAt || row.ownerUserId !== identity.userId || row.purpose !== "lab_report") {
      throw new ApiError("not_found", "Lab report file not found");
    }
    if (!row.uploadedAt || row.mime !== "application/pdf") throw new ApiError("conflict", "The report upload is not a completed PDF");
    const existing = await db.query<{ id: string }>(`select id from "LabReport" where "fileId"=$1 limit 1`, [row.id]);
    if (existing.rows.length) throw new ApiError("conflict", "This file is already attached to a report");

    if (!env.FIELD_ENCRYPTION_KEY || !env.FIELD_ENCRYPTION_KEY_ID) {
      throw new ApiError("internal_error", "Report encryption is not configured");
    }
    const cipher = new FieldCipher(env.FIELD_ENCRYPTION_KEY_ID, {
      [env.FIELD_ENCRYPTION_KEY_ID]: env.FIELD_ENCRYPTION_KEY,
    });
    const storage = storageConfig(env);
    const root = path.resolve(storage.root);
    const key = row.key.replace(/\\/g, "/");
    if (key.includes("\0") || key.split("/").includes("..")) throw new ApiError("not_found", "Lab report file not found");
    const resolved = path.resolve(root, key);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new ApiError("not_found", "Lab report file not found");
    let fs;
    try {
      fs = await import("node:fs/promises");
      const plain = await fs.readFile(resolved);
      if (!plain.length || plain.length > storage.maxFileSize) throw new ApiError("payload_too_large", "Lab report file is too large");
      if (row.encrypted) throw new ApiError("conflict", "The report file is already encrypted");
      await fs.writeFile(resolved, encryptBytes(cipher, plain, `LabReport:${row.id}`), { mode: 0o600 });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError("not_found", "Lab report file not found");
    }
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const report = await withTransaction(pool, async (client) => {
      await client.query(`update "FileObject" set encrypted=true where id=$1`, [row.id]);
      const last = await client.query<{ version: number }>(
        `select version from "LabReport" where "labOrderId"=$1 order by version desc limit 1`,
        [req.params.id],
      );
      const created = await client.query<{ id: string; version: number }>(
        `insert into "LabReport" ("id","labOrderId","fileId",version,"createdAt")
         values ($1,$2,$3,$4,now()) returning id,version`,
        [randomUUID(), req.params.id, row.id, (last.rows[0]?.version ?? 0) + 1],
      );
      await client.query(
        `update "LabOrder" set status='result_entered',"verifiedAt"=null,"updatedAt"=now() where id=$1`,
        [req.params.id],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'lab.report.attach','LabReport',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, created.rows[0]!.id,
          JSON.stringify({ labOrderId: req.params.id, fileId: row.id, version: created.rows[0]!.version }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return created.rows[0]!;
    });
    res.status(201).json(report);
  }));

  router.post("/lab/reports/:id/verify", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("labreport.verify")) throw new ApiError("forbidden", "Lab report verification permission is required");
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    await withTransaction(pool, async (client) => {
      const report = await client.query<{ id: string; labOrderId: string; version: number; verifiedAt: Date | null }>(
        `select id,"labOrderId",version,"verifiedAt" from "LabReport" where id=$1 limit 1`,
        [req.params.id],
      );
      if (!report.rows[0]) throw new ApiError("not_found", "Lab report not found");
      if (report.rows[0].verifiedAt) throw new ApiError("conflict", "Already verified");
      const latest = await client.query<{ id: string }>(
        `select id from "LabReport" where "labOrderId"=$1 order by version desc limit 1`,
        [report.rows[0].labOrderId],
      );
      if (latest.rows[0]?.id !== req.params.id) throw new ApiError("conflict", "Only the latest report version can be verified");
      const verified = await client.query(
        `update "LabReport" set "verifiedAt"=now(),"verifiedById"=$2 where id=$1 and "verifiedAt" is null`,
        [req.params.id, identity.userId],
      );
      if (verified.rowCount !== 1) throw new ApiError("conflict", "The report changed meanwhile");
      await client.query(
        `update "LabResult" lr set "verifiedAt"=now(),"verifiedById"=$2
         from "LabOrderItem" loi
         where loi.id=lr."labOrderItemId" and loi."labOrderId"=$1 and lr."verifiedAt" is null`,
        [report.rows[0].labOrderId, identity.userId],
      );
      await client.query(
        `update "LabOrder" set status='verified',"verifiedAt"=now(),"updatedAt"=now() where id=$1`,
        [report.rows[0].labOrderId],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'lab.report.verify','LabReport',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, req.params.id,
          JSON.stringify({ labOrderId: report.rows[0].labOrderId, version: report.rows[0].version }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
    });
    res.status(200).json({ id: req.params.id, verified: true });
  }));

  router.post("/lab/reports/:id/release", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("labreport.release")) throw new ApiError("forbidden", "Lab report release permission is required");
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    await withTransaction(pool, async (client) => {
      const report = await client.query<{ id: string; labOrderId: string; version: number; verifiedAt: Date | null; releasedAt: Date | null }>(
        `select id,"labOrderId",version,"verifiedAt","releasedAt" from "LabReport" where id=$1 limit 1`,
        [req.params.id],
      );
      if (!report.rows[0]) throw new ApiError("not_found", "Lab report not found");
      if (!report.rows[0].verifiedAt) throw new ApiError("conflict", "A report must be verified before it is released");
      if (report.rows[0].releasedAt) throw new ApiError("conflict", "Already released");
      const latest = await client.query<{ id: string }>(
        `select id from "LabReport" where "labOrderId"=$1 order by version desc limit 1`,
        [report.rows[0].labOrderId],
      );
      if (latest.rows[0]?.id !== req.params.id) throw new ApiError("conflict", "Only the latest verified report can be released");
      const released = await client.query(
        `update "LabReport" set "releasedAt"=now(),"releasedById"=$2 where id=$1 and "releasedAt" is null`,
        [req.params.id, identity.userId],
      );
      if (released.rowCount !== 1) throw new ApiError("conflict", "The report changed meanwhile");
      const orderUpdated = await client.query(
        `update "LabOrder" set status='released',"releasedAt"=now(),"updatedAt"=now()
         where id=$1 and status='verified'`,
        [report.rows[0].labOrderId],
      );
      if (orderUpdated.rowCount !== 1) throw new ApiError("conflict", "The lab order changed meanwhile");
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'lab.report.release','LabReport',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, req.params.id,
          JSON.stringify({ labOrderId: report.rows[0].labOrderId, version: report.rows[0].version }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
    });
    res.status(200).json({ id: req.params.id, released: true });
  }));

  router.get("/lab/reports/:id/download", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const report = await db.query<{ labOrderId: string; patientId: string; releasedAt: Date | null; fileId: string }>(
      `select lr."labOrderId",lo."patientId",lr."releasedAt",lr."fileId"
       from "LabReport" lr join "LabOrder" lo on lo.id=lr."labOrderId"
       where lr.id=$1 limit 1`,
      [req.params.id],
    );
    if (!report.rows[0]) throw new ApiError("not_found", "Lab report not found");
    const row = report.rows[0];
    if (identity.roles.includes("patient")) {
      const reachable = await reachablePatientIds(db, identity.patientId!);
      if (!row.releasedAt || !reachable.has(row.patientId)) throw new ApiError("not_found", "Lab report not found");
    } else if (!identity.permissions.has("labreport.read")) {
      throw new ApiError("forbidden", "Lab report read permission is required");
    }
    const file = await db.query<{ id: string; key: string; mime: string; originalName: string | null; deletedAt: Date | null; uploadedAt: Date | null }>(
      `select id,key,mime,"originalName","deletedAt","uploadedAt" from "FileObject" where id=$1 limit 1`,
      [row.fileId],
    );
    if (!file.rows[0] || file.rows[0].deletedAt || !file.rows[0].uploadedAt) {
      throw new ApiError("not_found", "Lab report file not found");
    }
    await db.query(
      `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
       values ($1,$2,'lab.report.download','LabReport',$3,$4::jsonb,$5,$6,$7,false,now())`,
      [identity.userId, identity.roles[0] ?? null, req.params.id,
        JSON.stringify({ fileId: row.fileId }), req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
    );
    res.status(200).json({
      url: signedDownloadUrl(env, req, row.fileId, identity.userId),
      mime: file.rows[0].mime,
      filename: file.rows[0].originalName ?? `lab-report-${req.params.id}.pdf`,
    });
  }));

  router.get("/my/lab-orders", asyncHandler(async (req, res) => {
    const identity = await patientIdentity(db, env, req);
    const reachable = await reachablePatientIds(db, identity.patientId!);
    if (!reachable.size) return res.status(200).json({ items: [] });
    const ids = [...reachable];
    const rows = await db.query<Record<string, unknown>>(
      `select lo.id,lo."orderNo",lo."patientId",lo.source,lo.status,lo.priority,lo."createdAt",
              p.uhid,p.name as "patientName"
       from "LabOrder" lo join "Patient" p on p.id=lo."patientId"
       where lo."patientId"=any($1::text[])
       order by lo."createdAt" desc limit 50`,
      [ids],
    );
    const orderIds = rows.rows.map((row) => String(row.id));
    const [items, reports] = orderIds.length
      ? await Promise.all([
          db.query<{ labOrderId: string; id: string; labTestId: string | null; packageId: string | null; nameTe: string | null; nameEn: string | null }>(
            `select loi."labOrderId",loi.id,loi."labTestId",loi."packageId",
                    coalesce(lt."nameTe",pkg."nameTe") as "nameTe",coalesce(lt."nameEn",pkg."nameEn") as "nameEn"
             from "LabOrderItem" loi
             left join "LabTest" lt on lt.id=loi."labTestId"
             left join "Package" pkg on pkg.id=loi."packageId"
             where loi."labOrderId"=any($1::text[])`,
            [orderIds],
          ),
          db.query<{ labOrderId: string; id: string; version: number; releasedAt: Date | null }>(
            `select "labOrderId",id,version,"releasedAt" from "LabReport"
             where "labOrderId"=any($1::text[]) order by version desc`,
            [orderIds],
          ),
        ])
      : [{ rows: [] as Array<{ labOrderId: string; id: string; labTestId: string | null; packageId: string | null; nameTe: string | null; nameEn: string | null }> },
         { rows: [] as Array<{ labOrderId: string; id: string; version: number; releasedAt: Date | null }> }];
    const itemsByOrder = new Map<string, typeof items.rows>();
    for (const item of items.rows) itemsByOrder.set(item.labOrderId, [...(itemsByOrder.get(item.labOrderId) ?? []), item]);
    const reportsByOrder = new Map<string, typeof reports.rows>();
    for (const report of reports.rows) reportsByOrder.set(report.labOrderId, [...(reportsByOrder.get(report.labOrderId) ?? []), report]);
    res.status(200).json({
      items: rows.rows.map((row) => ({
        id: row.id,
        orderNo: row.orderNo,
        patientId: row.patientId,
        patientUhid: row.uhid,
        patientName: row.patientName,
        source: row.source,
        status: row.status,
        priority: row.priority,
        createdAt: dateIso(row.createdAt),
        items: (itemsByOrder.get(String(row.id)) ?? []).map((item) => ({
          id: item.id,
          nameTe: item.nameTe,
          nameEn: item.nameEn,
        })),
        reports: (reportsByOrder.get(String(row.id)) ?? [])
          .filter((report) => report.releasedAt)
          .map((report) => ({ id: report.id, version: report.version, releasedAt: dateIso(report.releasedAt) })),
      })),
    });
  }));

  router.get("/files/:id/content", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    query: z.object({
      u: z.string().min(1).max(80),
      exp: z.coerce.number().int().positive(),
      sig: z.string().regex(/^[0-9a-f]{64}$/),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    if (!verifySignedDownload(env, String(req.params.id), {
      u: String(req.query.u),
      exp: Number(req.query.exp),
      sig: String(req.query.sig),
    })) throw new ApiError("not_found", "Download link is invalid or expired");
    const file = await db.query<{ key: string; mime: string; originalName: string | null; uploadedAt: Date | null; deletedAt: Date | null; encrypted: boolean }>(
      `select key,mime,"originalName","uploadedAt","deletedAt",encrypted from "FileObject" where id=$1 limit 1`,
      [req.params.id],
    );
    if (!file.rows[0] || !file.rows[0].uploadedAt || file.rows[0].deletedAt) {
      throw new ApiError("not_found", "File not found");
    }
    const report = await db.query<{ patientId: string; releasedAt: Date | null }>(
      `select lo."patientId",lr."releasedAt"
       from "LabReport" lr join "LabOrder" lo on lo.id=lr."labOrderId"
       where lr."fileId"=$1 limit 1`,
      [req.params.id],
    );
    if (!report.rows[0]) throw new ApiError("not_found", "File not found");
    const user = await db.query<{ patientId: string | null }>(
      `select "patientId" from "User" where id=$1 limit 1`,
      [String(req.query.u)],
    );
    if (!report.rows[0].releasedAt) throw new ApiError("not_found", "Report is not released");
    if (user.rows[0]?.patientId) {
      const reachable = await reachablePatientIds(db, user.rows[0].patientId);
      if (!reachable.has(report.rows[0].patientId)) throw new ApiError("not_found", "Report not found");
    } else {
      const identity = await db.query<{ id: string }>(
        `select ur."userId" as id
         from "UserRole" ur join "Role" r on r.id=ur."roleId"
         join "RolePermission" rp on rp."roleId"=r.id
         join "Permission" p on p.id=rp."permissionId"
         where ur."userId"=$1 and p.key='labreport.read' limit 1`,
        [String(req.query.u)],
      );
      if (!identity.rows.length) throw new ApiError("not_found", "Report not found");
    }
    const storage = storageConfig(env);
    const root = path.resolve(storage.root);
    const key = String(file.rows[0].key).replace(/\\/g, "/");
    if (key.includes("\0") || key.split("/").includes("..")) throw new ApiError("not_found", "File not found");
    const resolved = path.resolve(root, key);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new ApiError("not_found", "File not found");
    let fs;
    try {
      fs = await import("node:fs/promises");
      const stat = await fs.stat(resolved);
      if (!stat.isFile()) throw new ApiError("not_found", "File not found");
      const stored = await fs.readFile(resolved);
      let data: Uint8Array = new Uint8Array(stored);
      if (file.rows[0].encrypted) {
        if (!env.FIELD_ENCRYPTION_KEY || !env.FIELD_ENCRYPTION_KEY_ID) throw new ApiError("internal_error", "Report encryption is not configured");
        const cipher = new FieldCipher(env.FIELD_ENCRYPTION_KEY_ID, { [env.FIELD_ENCRYPTION_KEY_ID]: env.FIELD_ENCRYPTION_KEY });
        data = decryptBytes(cipher, stored, `LabReport:${req.params.id}`);
      }
      res.setHeader("content-type", file.rows[0].mime);
      res.setHeader("content-disposition", `attachment; filename="${String(file.rows[0].originalName ?? path.basename(resolved)).replace(/["\r\n]/g, "_")}"`);
      res.setHeader("cache-control", "no-store");
      res.status(200).send(data);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError("not_found", "File not found");
    }
  }));

  return router;
}
