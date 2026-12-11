import type { NextFunction, Request, Response, Router } from "express";
import { Router as createRouter } from "express";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import multer from "multer";
import type { DatabaseConnection } from "../database/connection.ts";
import type { ExpressEnv } from "../config/env.ts";
import { loadIdentity, verifyAccess } from "./express-auth.ts";
import { ApiError } from "../utils/ApiError.ts";
import { asyncHandler } from "../utils/asyncHandler.ts";

const bannerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 20 },
});

function bannerFolder(placement: string): string {
  if (placement === "mainbar" || placement === "home.hero" || placement === "homepage.mainbar") return "mainbar";
  if (placement === "popup.poster" || placement === "popup" || placement === "homepage.popup") return "popup-posters";
  if (placement.startsWith("homepage.")) return "homepage";
  if (placement.startsWith("departments.")) return "departments";
  if (placement.startsWith("doctors.")) return "doctors";
  if (placement.startsWith("services.")) return "services";
  if (placement.startsWith("gallery.")) return "gallery";
  return "homepage";
}

function placementExt(mime: string): ".jpg" | ".png" | ".webp" | null {
  if (mime === "image/jpeg") return ".jpg";
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  return null;
}

function sniffImage(buffer: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

function imageSize(buffer: Buffer, mime: string): { width: number; height: number } {
  if (mime === "image/png" && buffer.length >= 24) return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  if (mime === "image/webp" && buffer.length >= 30) {
    const width = (buffer.readUInt16LE(26) & 0x3fff);
    const height = (buffer.readUInt16LE(28) & 0x3fff);
    return { width, height };
  }
  if (mime === "image/jpeg") {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) { offset++; continue; }
      const marker = buffer[offset + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      }
      if (!marker || marker === 0xd8 || marker === 0xd9) { offset += 2; continue; }
      const length = buffer.readUInt16BE(offset + 2);
      offset += 2 + length;
    }
  }
  return { width: 1920, height: 1080 };
}

function requestCookies(req: Request): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

export function createExpressAdminRoutes(db: DatabaseConnection, env: ExpressEnv): Router {
  const router = createRouter();

  router.use(asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.path.startsWith("/admin")) {
      next();
      return;
    }
    const payload = verifyAccess(env, requestCookies(req).nmh_at_portal_admin ?? "");
    if (!payload?.sub || !payload.sid) throw new ApiError("session_expired", "Session expired");
    const userId = String(payload.sub);
    const sessionId = String(payload.sid);
    const session = await db.query<{ id: string }>(
      `select id from "Session" where id=$1 and "userId"=$2 and portal='portal_admin'
       and "revokedAt" is null and "expiresAt" > now() limit 1`,
      [sessionId, userId],
    );
    if (session.rows.length !== 1) throw new ApiError("session_expired", "Session expired");
    const identity = await loadIdentity(db, userId);
    if (!identity || identity.user?.status !== "active") throw new ApiError("unauthenticated", "Authentication required");
    req.authContext = {
      userId,
      sessionId,
      portal: "portal_admin",
      roles: identity.roles,
      permissions: new Set(identity.permissions),
    };
    next();
  }));

  const requirePermission = (permission: string) => (req: Request, _res: Response, next: NextFunction) => {
    if (!req.authContext?.permissions.has(permission)) {
      next(new ApiError("forbidden", "You do not have permission for this action", { permission }));
      return;
    }
    next();
  };

  const storageRoot = path.resolve(env.LOCAL_STORAGE_PATH);

  const saveBannerImage = async (file: Express.Multer.File, placement: string): Promise<{ key: string; mime: string; size: number; sha256: string; width: number; height: number }> => {
    const mime = sniffImage(file.buffer);
    if (!mime || file.mimetype !== mime) throw new ApiError("unsupported_media_type", "The upload is not a valid JPEG, PNG or WebP image");
    if (file.buffer.length < 1 || file.buffer.length > 10 * 1024 * 1024) throw new ApiError("payload_too_large", "Image size must be between 1 byte and 10 MB");
    const ext = placementExt(mime);
    if (!ext) throw new ApiError("unsupported_media_type", "Unsupported image format");
    const folder = bannerFolder(placement);
    const folderPath = path.resolve(storageRoot, folder);
    if (folderPath !== path.resolve(storageRoot, folder) || !folderPath.startsWith(path.resolve(storageRoot) + path.sep)) {
      throw new ApiError("bad_request", "Invalid image placement");
    }
    await mkdir(folderPath, { recursive: true });
    const filename = `${randomUUID()}${ext}`;
    const relativeKey = `${folder}/${filename}`;
    await writeFile(path.join(folderPath, filename), file.buffer, { flag: "wx" });
    const size = imageSize(file.buffer, mime);
    return {
      key: relativeKey,
      mime,
      size: file.buffer.length,
      sha256: createHash("sha256").update(file.buffer).digest("hex"),
      width: size.width,
      height: size.height,
    };
  };

  router.post("/admin/catalog/media/local-upload", requirePermission("content.edit"), bannerUpload.single("image"), asyncHandler(async (req: Request, res: Response) => {
    const file = req.file as Express.Multer.File | undefined;
    if (!file) throw new ApiError("validation_failed", "An image is required");
    const placement = String(req.body?.placement ?? "homepage");
    if (!/^[a-z0-9_.-]{2,60}$/.test(placement)) throw new ApiError("validation_failed", "Invalid image placement");
    const image = await saveBannerImage(file, placement);
    const fileId = randomUUID();
    const mediaId = randomUUID();
    const fallbackAlt = String(req.body?.altTe ?? req.body?.altEn ?? "Banner image").trim() || "Banner image";
    const altTe = String(req.body?.altTe ?? "").trim() || fallbackAlt;
    const altEn = String(req.body?.altEn ?? "").trim() || fallbackAlt;
    await db.query(
      `INSERT INTO "FileObject" ("id","bucket","key","mime","originalName","sizeBytes","sha256","purpose","avStatus","ownerUserId","uploadedAt","deletedAt")
       VALUES ($1,'nmh-public',$2,$3,$4,$5,$6,'media','clean',$7,now(),NULL)`,
      [fileId, image.key, image.mime, file.originalname.slice(0, 200), image.size, image.sha256, req.authContext?.userId ?? null],
    );
    await db.query(
      `INSERT INTO "MediaAsset" ("id","fileId","altTe","altEn","focalX","focalY","width","height","category","mock","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,0.5,0.5,$5,$6,$7,false,now(),now())`,
      [mediaId, fileId, altTe, altEn, image.width, image.height, bannerFolder(placement)],
    );
    res.status(201).json({
      id: mediaId,
      fileId,
      altTe,
      altEn,
      width: image.width,
      height: image.height,
      url: `/nmh_uploads/${image.key.split("/").map(encodeURIComponent).join("/")}`,
    });
  }));

  router.post("/admin/catalog/banners/upload", requirePermission("content.edit"), bannerUpload.array("images", 20), asyncHandler(async (req: Request, res: Response) => {
    const placement = String(req.body?.placement ?? "");
    if (!/^[a-z0-9_.-]{2,60}$/.test(placement)) throw new ApiError("validation_failed", "Invalid banner placement");
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length) throw new ApiError("validation_failed", "At least one image is required");
    const fallbackTitleEn = placement === "popup.poster" ? "Hospital Homepage Popup Poster" : placement === "mainbar" ? "Hospital Homepage Main Banner" : "Hospital Homepage Banner";
    const fallbackTitleTe = placement === "popup.poster" ? "హోమ్‌పేజీ పాప్-అప్ పోస్టర్" : placement === "mainbar" ? "హోమ్‌పేజీ ప్రధాన బ్యానర్" : "హోమ్‌పేజీ బ్యానర్";
    const titleTe = String(req.body?.titleTe ?? "").trim() || fallbackTitleTe;
    const titleEn = String(req.body?.titleEn ?? "").trim() || fallbackTitleEn;
    const altTe = String(req.body?.altTe ?? titleEn ?? "Website image").trim() || "Website image";
    const altEn = String(req.body?.altEn ?? titleEn ?? "Website image").trim() || "Website image";
    const publish = String(req.body?.published ?? "false") === "true";
    const sortStart = Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 0;

    const created: Record<string, unknown>[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        const image = await saveBannerImage(file, placement);
        const fileId = randomUUID();
        const mediaId = randomUUID();
        const bannerId = randomUUID();
        await db.query(
          `INSERT INTO "FileObject" ("id","bucket","key","mime","originalName","sizeBytes","sha256","purpose","avStatus","ownerUserId","uploadedAt","deletedAt")
           VALUES ($1,'nmh-public',$2,$3,$4,$5,$6,'media','clean',$7,now(),NULL)`,
          [fileId, image.key, image.mime, file.originalname.slice(0, 200), image.size, image.sha256, req.authContext?.userId ?? null],
        );
        await db.query(
          `INSERT INTO "MediaAsset" ("id","fileId","altTe","altEn","focalX","focalY","width","height","category","mock","createdAt","updatedAt")
           VALUES ($1,$2,$3,$4,0.5,0.5,$5,$6,$7,false,now(),now())`,
          [mediaId, fileId, altTe, altEn, image.width, image.height, bannerFolder(placement)],
        );
        await db.query(
          `INSERT INTO "Banner" ("id","placement","titleTe","titleEn","bodyTe","bodyEn","ctaLabelTe","ctaLabelEn","ctaHref","mediaId","startsAt","endsAt","sortOrder","status","publishedAt","mock","createdAt","updatedAt")
           VALUES ($1,$2,$3,$4,NULL,NULL,NULL,NULL,NULL,$5,NULL,NULL,$6,$7,$8,false,now(),now())`,
          [bannerId, placement, titleTe, titleEn, mediaId, sortStart + i, publish ? "published" : "draft", publish ? new Date() : null],
        );
        created.push({ id: bannerId, mediaId, fileId, key: image.key, url: `/nmh_uploads/${image.key.split("/").map(encodeURIComponent).join("/")}` });
      }
    } catch (error) {
      for (const item of created) {
        const key = String(item.key ?? "");
        if (!key || key.includes("..") || key.includes("\\")) continue;
        await unlink(path.join(storageRoot, ...key.split("/"))).catch(() => undefined);
      }
      throw error;
    }

    const intervalMs = Number(req.body?.intervalMs);
    const transitionMs = Number(req.body?.transitionMs);
    if (Number.isFinite(intervalMs) || Number.isFinite(transitionMs)) {
      const value = {
        intervalMs: Number.isFinite(intervalMs) ? Math.min(60000, Math.max(1000, intervalMs)) : 5000,
        transitionMs: Number.isFinite(transitionMs) ? Math.min(5000, Math.max(0, transitionMs)) : 1400,
        autoplay: String(req.body?.autoplay ?? "true") === "true",
        arrows: String(req.body?.arrows ?? "false") === "true",
        indicators: String(req.body?.indicators ?? "false") === "true",
        popupEnabled: placement === "popup.poster" ? String(req.body?.popupEnabled ?? "true") === "true" : true,
      };
      await db.query(
        `INSERT INTO "Setting" ("key","value","encrypted","isPublic","updatedAt")
         VALUES ($1,$2::jsonb,false,true,now())
         ON CONFLICT ("key") DO UPDATE SET "value"=EXCLUDED."value","isPublic"=true,"updatedAt"=now()`,
        [`banner.carousel.${placement}`, JSON.stringify(value)],
      );
    }
    res.status(201).json({ items: created });
  }));

  router.post("/admin/catalog/banners/:id/publish", requirePermission("content.publish"), asyncHandler(async (req: Request, res: Response) => {
    const result = await db.query<{ id: string }>(
      `UPDATE "Banner" SET "status"='published',"publishedAt"=COALESCE("publishedAt",now()),"updatedAt"=now() WHERE "id"=$1 RETURNING "id"`,
      [req.params.id],
    );
    if (!result.rows[0]) throw new ApiError("not_found", "Banner not found");
    const full = await db.query<Record<string, unknown>>(`select * from "Banner" where "id"=$1 limit 1`, [req.params.id]);
    const row = full.rows[0];
    res.status(200).json({
      id: result.rows[0].id,
      status: "published",
      publishedAt: row?.publishedAt instanceof Date ? row.publishedAt.toISOString() : row?.publishedAt ?? new Date().toISOString(),
      live: row ?? null,
      draft: null,
      versions: [],
    });
  }));

  router.post("/admin/catalog/banners/:id/unpublish", requirePermission("content.publish"), asyncHandler(async (req: Request, res: Response) => {
    const result = await db.query<{ id: string }>(
      `UPDATE "Banner" SET "status"='draft',"updatedAt"=now() WHERE "id"=$1 RETURNING "id"`,
      [req.params.id],
    );
    if (!result.rows[0]) throw new ApiError("not_found", "Banner not found");
    res.status(200).json({ id: result.rows[0].id, status: "draft", publishedAt: null, live: null, draft: null, versions: [] });
  }));

  router.post("/admin/catalog/banners/:id/archive", requirePermission("content.publish"), asyncHandler(async (req: Request, res: Response) => {
    const result = await db.query<{ id: string }>(
      `UPDATE "Banner" SET "status"='draft',"updatedAt"=now() WHERE "id"=$1 RETURNING "id"`,
      [req.params.id],
    );
    if (!result.rows[0]) throw new ApiError("not_found", "Banner not found");
    res.status(200).json({ id: result.rows[0].id, status: "draft" });
  }));

  router.put("/admin/catalog/banners/:id/image", requirePermission("content.edit"), bannerUpload.single("image"), asyncHandler(async (req: Request, res: Response) => {
    const file = req.file as Express.Multer.File | undefined;
    if (!file) throw new ApiError("validation_failed", "One image is required");
    const banner = await db.query<{ id: string; placement: string; mediaId: string | null }>(
      `SELECT "id","placement","mediaId" FROM "Banner" WHERE "id"=$1 LIMIT 1`,
      [req.params.id],
    );
    if (!banner.rows[0]) throw new ApiError("not_found", "Banner not found");
    const oldMediaId = banner.rows[0].mediaId;
    const oldFile = oldMediaId ? await db.query<{ key: string }>(
      `SELECT fo."key" FROM "MediaAsset" ma JOIN "FileObject" fo ON fo."id"=ma."fileId" WHERE ma."id"=$1 LIMIT 1`,
      [oldMediaId],
    ) : { rows: [] as { key: string }[] };
    const image = await saveBannerImage(file, banner.rows[0].placement);
    const fileId = randomUUID();
    const mediaId = randomUUID();
    try {
      await db.query(
        `INSERT INTO "FileObject" ("id","bucket","key","mime","originalName","sizeBytes","sha256","purpose","avStatus","ownerUserId","uploadedAt","deletedAt")
         VALUES ($1,'nmh-public',$2,$3,$4,$5,$6,'media','clean',$7,now(),NULL)`,
        [fileId, image.key, image.mime, file.originalname.slice(0, 200), image.size, image.sha256, req.authContext?.userId ?? null],
      );
      await db.query(
        `INSERT INTO "MediaAsset" ("id","fileId","altTe","altEn","focalX","focalY","width","height","category","mock","createdAt","updatedAt")
         VALUES ($1,$2,$3,$4,0.5,0.5,$5,$6,$7,false,now(),now())`,
        [mediaId, fileId, String(req.body?.altTe ?? ""), String(req.body?.altEn ?? ""), image.width, image.height, bannerFolder(banner.rows[0].placement)],
      );
      await db.query(
        `UPDATE "Banner" SET "mediaId"=$1,"updatedAt"=now() WHERE "id"=$2`,
        [mediaId, req.params.id],
      );
    } catch (error) {
      await unlink(path.join(storageRoot, ...image.key.split("/"))).catch(() => undefined);
      throw error;
    }

    if (oldMediaId) {
      const references = await db.query<{ count: number }>(
        `SELECT (
           (SELECT count(*) FROM "Banner" WHERE "mediaId"=$1)
           + (SELECT count(*) FROM "Department" WHERE "heroMediaId"=$1)
           + (SELECT count(*) FROM "Doctor" WHERE "photoMediaId"=$1)
           + (SELECT count(*) FROM "Service" WHERE "heroMediaId"=$1)
           + (SELECT count(*) FROM "Package" WHERE "heroMediaId"=$1)
           + (SELECT count(*) FROM "Scheme" WHERE "logoMediaId"=$1)
           + (SELECT count(*) FROM "Insurer" WHERE "logoMediaId"=$1)
           + (SELECT count(*) FROM "GalleryItem" WHERE "mediaId"=$1)
           + (SELECT count(*) FROM "Camp" WHERE "mediaId"=$1)
           + (SELECT count(*) FROM "Testimonial" WHERE "mediaId"=$1)
         )::int AS count`,
        [oldMediaId],
      );
      if ((references.rows[0]?.count ?? 0) === 0) {
        await db.query(`UPDATE "FileObject" fo SET "deletedAt"=now() WHERE fo."id"=(SELECT "fileId" FROM "MediaAsset" WHERE "id"=$1)`, [oldMediaId]);
        await db.query(`DELETE FROM "MediaAsset" WHERE "id"=$1`, [oldMediaId]);
        const oldKey = oldFile.rows[0]?.key;
        if (oldKey && !oldKey.includes("..") && !oldKey.includes("\\\\")) {
          await unlink(path.join(storageRoot, ...oldKey.split("/"))).catch(() => undefined);
        }
      }
    }
    res.status(200).json({ id: req.params.id, mediaId, key: image.key, url: `/nmh_uploads/${image.key.split("/").map(encodeURIComponent).join("/")}` });
  }));

  router.delete("/admin/catalog/banners/:id", requirePermission("content.edit"), asyncHandler(async (req: Request, res: Response) => {
    const banner = await db.query<{ mediaId: string | null }>(
      `SELECT "mediaId" FROM "Banner" WHERE "id"=$1 LIMIT 1`,
      [req.params.id],
    );
    if (!banner.rows[0]) throw new ApiError("not_found", "Banner not found");
    const mediaId = banner.rows[0].mediaId;
    await db.query(`DELETE FROM "Banner" WHERE "id"=$1`, [req.params.id]);

    if (mediaId) {
      const refs = await db.query<{ count: number }>(
        `SELECT (
           (SELECT count(*) FROM "Banner" WHERE "mediaId"=$1)
           + (SELECT count(*) FROM "Department" WHERE "heroMediaId"=$1)
           + (SELECT count(*) FROM "Doctor" WHERE "photoMediaId"=$1)
           + (SELECT count(*) FROM "Service" WHERE "heroMediaId"=$1)
           + (SELECT count(*) FROM "Package" WHERE "heroMediaId"=$1)
           + (SELECT count(*) FROM "Scheme" WHERE "logoMediaId"=$1)
           + (SELECT count(*) FROM "Insurer" WHERE "logoMediaId"=$1)
           + (SELECT count(*) FROM "GalleryItem" WHERE "mediaId"=$1)
           + (SELECT count(*) FROM "Camp" WHERE "mediaId"=$1)
           + (SELECT count(*) FROM "Testimonial" WHERE "mediaId"=$1)
         )::int AS count`,
        [mediaId],
      );
      if ((refs.rows[0]?.count ?? 0) === 0) {
        const file = await db.query<{ id: string; key: string }>(
          `SELECT fo."id",fo."key" FROM "MediaAsset" ma JOIN "FileObject" fo ON fo."id"=ma."fileId" WHERE ma."id"=$1 LIMIT 1`,
          [mediaId],
        );
        await db.query(`DELETE FROM "MediaAsset" WHERE "id"=$1`, [mediaId]);
        if (file.rows[0]) {
          await db.query(`UPDATE "FileObject" SET "deletedAt"=now() WHERE "id"=$1`, [file.rows[0].id]);
          if (!file.rows[0].key.includes("..") && !file.rows[0].key.includes("\\\\")) {
            await unlink(path.join(storageRoot, ...file.rows[0].key.split("/"))).catch(() => undefined);
          }
        }
      }
    }
    res.status(200).json({ ok: true });
  }));

  router.post("/admin/catalog/banners/config", requirePermission("content.edit"), asyncHandler(async (req: Request, res: Response) => {
    const placement = String(req.body?.placement ?? "");
    if (!/^[a-z0-9_.-]{2,60}$/.test(placement)) throw new ApiError("validation_failed", "Invalid banner placement");
    const intervalMs = Math.min(60000, Math.max(1000, Number(req.body?.intervalMs ?? 5000)));
    const transitionMs = Math.min(5000, Math.max(0, Number(req.body?.transitionMs ?? 1400)));
    const value = {
      intervalMs: Number.isFinite(intervalMs) ? intervalMs : 5000,
      transitionMs: Number.isFinite(transitionMs) ? transitionMs : 1400,
      autoplay: req.body?.autoplay !== false,
      arrows: req.body?.arrows === true,
      indicators: req.body?.indicators === true,
      popupEnabled: placement === "popup.poster" ? req.body?.popupEnabled !== false : true,
    };
    await db.query(
      `INSERT INTO "Setting" ("key","value","encrypted","isPublic","updatedAt")
       VALUES ($1,$2::jsonb,false,true,now())
       ON CONFLICT ("key") DO UPDATE SET "value"=EXCLUDED."value","isPublic"=true,"updatedAt"=now()`,
      [`banner.carousel.${placement}`, JSON.stringify(value)],
    );
    res.status(200).json({ placement, carousel: value });
  }));

  router.post("/admin/catalog/banners", requirePermission("content.edit"), asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const placement = typeof body.placement === "string" && /^[a-z0-9_.-]{2,60}$/.test(body.placement) ? body.placement : "popup.poster";
    const fallbackTitleEn = placement === "popup.poster" ? "Hospital Homepage Popup Poster" : placement === "mainbar" ? "Hospital Homepage Main Banner" : "Hospital Homepage Banner";
    const fallbackTitleTe = placement === "popup.poster" ? "హోమ్‌పేజీ పాప్-అప్ పోస్టర్" : placement === "mainbar" ? "హోమ్‌పేజీ ప్రధాన బ్యానర్" : "హోమ్‌పేజీ బ్యానర్";
    const titleTe = typeof body.titleTe === "string" && body.titleTe.trim() ? body.titleTe.trim() : fallbackTitleTe;
    const titleEn = typeof body.titleEn === "string" && body.titleEn.trim() ? body.titleEn.trim() : fallbackTitleEn;
    const sortOrder = typeof body.sortOrder === "number" && Number.isFinite(body.sortOrder) ? Math.min(100000, Math.max(0, body.sortOrder)) : 0;
    const mediaId = typeof body.mediaId === "string" && body.mediaId.trim() ? body.mediaId.trim() : null;
    const id = randomUUID();
    const result = await db.query<{ id: string }>(
      `INSERT INTO "Banner" ("id","placement","titleTe","titleEn","bodyTe","bodyEn","ctaLabelTe","ctaLabelEn","ctaHref","mediaId","startsAt","endsAt","sortOrder","status","publishedAt","mock","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'draft',NULL,false,now(),now())
       RETURNING "id"`,
      [
        id, placement, titleTe, titleEn,
        typeof body.bodyTe === "string" && body.bodyTe.trim() ? body.bodyTe.trim() : null,
        typeof body.bodyEn === "string" && body.bodyEn.trim() ? body.bodyEn.trim() : null,
        typeof body.ctaLabelTe === "string" && body.ctaLabelTe.trim() ? body.ctaLabelTe.trim() : null,
        typeof body.ctaLabelEn === "string" && body.ctaLabelEn.trim() ? body.ctaLabelEn.trim() : null,
        typeof body.ctaHref === "string" && body.ctaHref.trim() ? body.ctaHref.trim() : null,
        mediaId,
        typeof body.startsAt === "string" && body.startsAt ? body.startsAt : null,
        typeof body.endsAt === "string" && body.endsAt ? body.endsAt : null,
        sortOrder,
      ],
    );
    const created = result.rows[0];
    if (!created) throw new ApiError("not_found", "Banner could not be created");
    res.status(201).json({
      id: created.id,
      status: "draft",
      publishedAt: null,
      live: null,
      draft: { version: 1, data: { ...body, placement, titleTe, titleEn, sortOrder, mediaId }, previewToken: "" },
      versions: [],
    });
  }));

  router.put("/admin/catalog/banners/:id/draft", requirePermission("content.edit"), asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const placement = typeof body.placement === "string" && /^[a-z0-9_.-]{2,60}$/.test(body.placement) ? body.placement : "popup.poster";
    const fallbackTitleEn = placement === "popup.poster" ? "Hospital Homepage Popup Poster" : placement === "mainbar" ? "Hospital Homepage Main Banner" : "Hospital Homepage Banner";
    const fallbackTitleTe = placement === "popup.poster" ? "హోమ్‌పేజీ పాప్-అప్ పోస్టర్" : placement === "mainbar" ? "హోమ్‌పేజీ ప్రధాన బ్యానర్" : "హోమ్‌పేజీ బ్యానర్";
    const sortOrder = typeof body.sortOrder === "number" && Number.isFinite(body.sortOrder) ? Math.min(100000, Math.max(0, body.sortOrder)) : 0;
    const result = await db.query<Record<string, unknown>>(
      `UPDATE "Banner" SET "placement"=$1,"titleTe"=$2,"titleEn"=$3,"bodyTe"=$4,"bodyEn"=$5,"ctaLabelTe"=$6,"ctaLabelEn"=$7,"ctaHref"=$8,"mediaId"=$9,"startsAt"=$10,"endsAt"=$11,"sortOrder"=$12,"updatedAt"=now()
       WHERE "id"=$13 RETURNING *`,
      [
        placement,
        typeof body.titleTe === "string" && body.titleTe.trim() ? body.titleTe.trim() : fallbackTitleTe,
        typeof body.titleEn === "string" && body.titleEn.trim() ? body.titleEn.trim() : fallbackTitleEn,
        typeof body.bodyTe === "string" && body.bodyTe.trim() ? body.bodyTe.trim() : null,
        typeof body.bodyEn === "string" && body.bodyEn.trim() ? body.bodyEn.trim() : null,
        typeof body.ctaLabelTe === "string" && body.ctaLabelTe.trim() ? body.ctaLabelTe.trim() : null,
        typeof body.ctaLabelEn === "string" && body.ctaLabelEn.trim() ? body.ctaLabelEn.trim() : null,
        typeof body.ctaHref === "string" && body.ctaHref.trim() ? body.ctaHref.trim() : null,
        typeof body.mediaId === "string" && body.mediaId.trim() ? body.mediaId.trim() : null,
        typeof body.startsAt === "string" && body.startsAt ? body.startsAt : null,
        typeof body.endsAt === "string" && body.endsAt ? body.endsAt : null,
        sortOrder,
        req.params.id,
      ],
    );
    if (!result.rows[0]) throw new ApiError("not_found", "Banner not found");
    const row = result.rows[0];
    res.status(200).json({
      id: row.id,
      status: row.status,
      publishedAt: row.publishedAt instanceof Date ? row.publishedAt.toISOString() : row.publishedAt,
      live: row.status === "published" ? row : null,
      draft: { version: 1, data: body, previewToken: "" },
      versions: [],
    });
  }));

  router.get("/admin/badges", asyncHandler(async (req: Request, res: Response) => {
    const permissions = req.authContext?.permissions ?? new Set<string>();
    const counts: Record<string, number> = {};
    if (permissions.has("appointment.read")) {
      counts.appointments = (await db.query<{ count: number }>(`
        select count(*)::int count from "Appointment"
        where status='booked'
          and "slotStart" >= date_trunc('day', (now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata'
          and "slotStart" < (date_trunc('day', (now() at time zone 'Asia/Kolkata')) + interval '1 day') at time zone 'Asia/Kolkata'
      `)).rows[0]?.count ?? 0;
    }
    if (permissions.has("bill.read") || permissions.has("lab.sample.collect")) {
      counts.testOrders = (await db.query<{ count: number }>(`select count(*)::int count from "StoreOrder"`)).rows[0]?.count ?? 0;
    }
    if (permissions.has("labreport.read")) {
      counts.reports = (await db.query<{ count: number }>(`select count(*)::int count from "LabOrder"`)).rows[0]?.count ?? 0;
    }
    if (permissions.has("callback.manage") || permissions.has("callback.read")) {
      counts.callbacks = (await db.query<{ count: number }>(`select count(*)::int count from "CallbackRequest" where status='received'`)).rows[0]?.count ?? 0;
    }
    if (permissions.has("ambulance.manage") || permissions.has("ambulance.read")) {
      counts.ambulance = (await db.query<{ count: number }>(`
        select count(*)::int count from "AmbulanceRequest"
        where status in ('received','dispatched','arrived')
      `)).rows[0]?.count ?? 0;
    }
    if (permissions.has("feedback.read") || permissions.has("complaint.manage")) {
      counts.feedback = (await db.query<{ count: number }>(`
        select count(*)::int count from "Complaint" where status in ('open','in_progress')
      `)).rows[0]?.count ?? 0;
    }
    res.status(200).json(counts);
  }));

  router.get("/admin/users", requirePermission("user.read"), asyncHandler(async (req: Request, res: Response) => {
    const kind = typeof req.query.kind === "string" ? req.query.kind : "staff";
    const limit = Math.min(Number(req.query.limit ?? 100) || 100, 500);
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : null;
    const values: unknown[] = [];
    let cursorClause = "";
    if (cursor) {
      values.push(cursor);
      cursorClause = `and u.id > $${values.length}`;
    }
    let kindClause = "";
    if (kind === "staff") {
      kindClause = `and not exists (select 1 from "UserRole" ur join "Role" r on r.id=ur."roleId" where ur."userId"=u.id and r.key='patient')`;
    } else if (kind === "patient") {
      kindClause = `and exists (select 1 from "UserRole" ur join "Role" r on r.id=ur."roleId" where ur."userId"=u.id and r.key='patient')`;
    }
    values.push(limit + 1);
    const rows = await db.query<{
      id: string; displayName: string; email: string | null; username: string | null;
      status: "active" | "disabled"; lockedUntil: Date | null; lastLoginAt: Date | null;
      totpEnabled: boolean; createdAt: Date;
    }>(`
      select u.id,u."displayName",u.email,u.username,u.status,u."lockedUntil",u."lastLoginAt",
             exists(select 1 from "TotpSecret" t where t."userId"=u.id and t."enabledAt" is not null) as "totpEnabled",
             u."createdAt"
      from "User" u
      where 1=1 ${kindClause} ${cursorClause}
      order by u.id
      limit $${values.length}
    `, values);
    const hasMore = rows.rows.length > limit;
    const items = rows.rows.slice(0, limit);
    for (const item of items as (typeof items[number] & { roles?: string[] })[]) {
      const roles = await db.query<{ key: string }>(
        `select r.key from "Role" r join "UserRole" ur on ur."roleId"=r.id where ur."userId"=$1 order by r.key`,
        [item.id],
      );
      item.roles = roles.rows.map((row) => row.key);
    }
    res.status(200).json({
      items: items.map((item) => ({
        ...item,
        lockedUntil: item.lockedUntil?.toISOString?.() ?? item.lockedUntil,
        lastLoginAt: item.lastLoginAt?.toISOString?.() ?? item.lastLoginAt,
        createdAt: item.createdAt?.toISOString?.() ?? item.createdAt,
      })),
      nextCursor: hasMore ? items.at(-1)?.id ?? null : null,
    });
  }));

  router.get("/admin/roles", requirePermission("user.read"), asyncHandler(async (_req: Request, res: Response) => {
    const roles = await db.query<{ key: string; nameEn: string; permissions: unknown }>(`
      select r.key,r."nameEn",
             coalesce(json_agg(p.key order by p.key) filter (where p.key is not null), '[]'::json) as permissions
      from "Role" r
      left join "RolePermission" rp on rp."roleId"=r.id
      left join "Permission" p on p.id=rp."permissionId"
      group by r.id,r.key,r."nameEn"
      order by r.key
    `);
    res.status(200).json({ items: roles.rows.map((row) => ({ key: row.key, nameEn: row.nameEn, permissions: row.permissions })) });
  }));

  router.get("/admin/audit", requirePermission("audit.read"), asyncHandler(async (_req: Request, res: Response) => {
    const rows = await db.query<{
      id: string; action: string; entity: string; entityId: string | null;
      actorUserId: string | null; before: unknown; after: unknown;
      createdAt: Date;
    }>(`
      select id,action,entity,"entityId","actorUserId","before","after","createdAt"
      from "AuditLog"
      order by "createdAt" desc,id desc
      limit 101
    `);
    const hasMore = rows.rows.length > 100;
    const items = rows.rows.slice(0, 100);
    res.status(200).json({
      items: items.map((row) => ({
        ...row,
        createdAt: row.createdAt?.toISOString?.() ?? row.createdAt,
      })),
      nextCursor: hasMore ? items.at(-1)?.id ?? null : null,
    });
  }));

  router.get("/admin/catalog/departments", requirePermission("catalog.edit"), asyncHandler(async (req: Request, res: Response) => {
    const limit = Math.min(Number(req.query.limit ?? 100) || 100, 1000);
    const rows = await db.query<{ id: string; slug: string; nameTe: string; nameEn: string; status: "draft"|"published"|"archived"; publishedAt: Date | null; updatedAt: Date }>(`
      select id,slug,"nameTe","nameEn",status,"publishedAt","updatedAt"
      from "Department"
      order by "sortOrder", "nameEn"
      limit $1
    `, [limit]);
    res.status(200).json({
      items: rows.rows.map((row) => ({
        id: row.id,
        status: row.status,
        title: row.nameEn,
        hasDraft: false,
        publishedAt: row.publishedAt?.toISOString?.() ?? row.publishedAt,
        updatedAt: row.updatedAt?.toISOString?.() ?? row.updatedAt,
      })),
      nextCursor: null,
    });
  }));

  router.get("/admin/catalog/doctors", requirePermission("catalog.edit"), asyncHandler(async (req: Request, res: Response) => {
    const limit = Math.min(Number(req.query.limit ?? 100) || 100, 1000);
    const rows = await db.query<{ id: string; slug: string; nameTe: string; nameEn: string; status: "draft"|"published"|"archived"; publishedAt: Date | null; updatedAt: Date }>(`
      select id,slug,"nameTe","nameEn",status,"publishedAt","updatedAt"
      from "Doctor"
      order by "nameEn"
      limit $1
    `, [limit]);
    res.status(200).json({
      items: rows.rows.map((row) => ({
        id: row.id,
        status: row.status,
        title: row.nameEn,
        hasDraft: false,
        publishedAt: row.publishedAt?.toISOString?.() ?? row.publishedAt,
        updatedAt: row.updatedAt?.toISOString?.() ?? row.updatedAt,
      })),
      nextCursor: null,
    });
  }));

  router.get("/admin/catalog/departments/:id", requirePermission("catalog.edit"), asyncHandler(async (req: Request, res: Response) => {
    const row = await db.query<Record<string, unknown>>(
      `select * from "Department" where id=$1 limit 1`,
      [req.params.id],
    );
    if (!row.rows[0]) throw new ApiError("not_found", "Department not found");
    const live = row.rows[0];
    res.status(200).json({
      id: live.id,
      status: live.status,
      publishedAt: live.publishedAt instanceof Date ? live.publishedAt.toISOString() : live.publishedAt,
      live,
      draft: null,
      versions: [],
    });
  }));

  router.get("/admin/catalog/doctors/:id", requirePermission("catalog.edit"), asyncHandler(async (req: Request, res: Response) => {
    const row = await db.query<Record<string, unknown>>(
      `select * from "Doctor" where id=$1 limit 1`,
      [req.params.id],
    );
    if (!row.rows[0]) throw new ApiError("not_found", "Doctor not found");
    const live = row.rows[0];
    res.status(200).json({
      id: live.id,
      status: live.status,
      publishedAt: live.publishedAt instanceof Date ? live.publishedAt.toISOString() : live.publishedAt,
      live,
      draft: null,
      versions: [],
    });
  }));

  router.get("/admin/catalog/media", requirePermission("catalog.edit"), asyncHandler(async (_req: Request, res: Response) => {
    const rows = await db.query<{
      id: string; fileId: string; altTe: string; altEn: string; width: number; height: number; category: string;
    }>(`select id,"fileId","altTe","altEn",width,height,category from "MediaAsset" order by "updatedAt" desc`);
    res.status(200).json({
      items: rows.rows.map((row) => ({ ...row, url: null })),
    });
  }));

  const catalogTables: Record<string, string> = {
    services: "Service",
    packages: "Package",
    "lab-tests": "LabTest",
    schemes: "Scheme",
    insurers: "Insurer",
    faqs: "Faq",
    banners: "Banner",
    gallery: "GalleryItem",
    camps: "Camp",
    jobs: "Job",
  };

  router.get("/admin/catalog/banners", requirePermission("catalog.edit"), asyncHandler(async (req: Request, res: Response) => {
    const limit = Math.min(Number(req.query.limit ?? 100) || 100, 1000);
    const rows = await db.query<Record<string, unknown>>(`
      select b.id,b.status,b."placement",b."titleEn",b."publishedAt",b."updatedAt",
             fo."originalName"
      from "Banner" b
      left join "MediaAsset" ma on ma."id"=b."mediaId"
      left join "FileObject" fo on fo."id"=ma."fileId"
      order by b."updatedAt" desc
      limit $1
    `, [limit]);
    const placementName = (placement: string) => ({
      "mainbar": "Hospital Homepage Main Banner",
      "popup.poster": "Hospital Homepage Popup Poster",
      "homepage": "Hospital Homepage",
      "departments": "Departments",
      "doctors": "Doctors",
      "services": "Hospital Services",
      "gallery": "Hospital Gallery",
    }[placement] ?? "Hospital Homepage Banner");
    const titleCase = (value: string) => value
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\b[a-f0-9]{8}-[a-f0-9-]{27,}\b/gi, "")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
      .replace(/\s+/g, " ")
      .trim();
    res.status(200).json({
      items: rows.rows.map((row) => {
        const placement = String(row.placement ?? "popup.poster");
        const explicitTitle = typeof row.titleEn === "string" ? row.titleEn.trim() : "";
        const filename = typeof row.originalName === "string" ? titleCase(row.originalName) : "";
        const fallback = filename && !/^[a-f0-9-]{20,}$/i.test(filename) ? `${filename} ${placement === "popup.poster" ? "Popup Poster" : "Banner"}` : placementName(placement);
        return {
          id: row.id,
          status: row.status,
          title: explicitTitle || fallback,
          hasDraft: row.status === "draft",
          publishedAt: row.publishedAt instanceof Date ? row.publishedAt.toISOString() : row.publishedAt,
          updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
          website: "Hospital Website",
          placement: placementName(placement),
          changeLabel: row.status === "published" ? "Published" : "Not published",
        };
      }),
      nextCursor: null,
    });
  }));

  router.get("/admin/catalog/:type", requirePermission("catalog.edit"), asyncHandler(async (req: Request, res: Response) => {
    const type = String(req.params.type ?? "");
    const table = catalogTables[type];
    if (!table) throw new ApiError("not_found", "Catalog type not found");
    const limit = Math.min(Number(req.query.limit ?? 100) || 100, 1000);
    const rows = await db.query<Record<string, unknown>>(
      `select id,slug,status,"nameEn","titleEn","publishedAt","updatedAt"
       from "${table}"
       order by "updatedAt" desc
       limit $1`,
      [limit],
    ).catch(async () => {
      const fallback = await db.query<Record<string, unknown>>(
        `select id,status,"publishedAt","updatedAt" from "${table}" order by "updatedAt" desc limit $1`,
        [limit],
      );
      return fallback;
    });
    res.status(200).json({
      items: rows.rows.map((row) => ({
        id: row.id,
        status: row.status,
        title: String(row.nameEn ?? row.titleEn ?? row.slug ?? row.id),
        hasDraft: false,
        publishedAt: row.publishedAt instanceof Date ? row.publishedAt.toISOString() : row.publishedAt,
        updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
      })),
      nextCursor: null,
    });
  }));

  router.get("/admin/catalog/:type/:id", requirePermission("catalog.edit"), asyncHandler(async (req: Request, res: Response) => {
    const type = String(req.params.type ?? "");
    const table = catalogTables[type];
    if (!table) throw new ApiError("not_found", "Catalog type not found");
    const row = await db.query<Record<string, unknown>>(
      `select * from "${table}" where id=$1 limit 1`,
      [req.params.id],
    );
    if (!row.rows[0]) throw new ApiError("not_found", "Catalog item not found");
    const live = row.rows[0];
    const bannerDraft = type === "banners" && live.status === "draft";
    res.status(200).json({
      id: live.id,
      status: live.status,
      publishedAt: live.publishedAt instanceof Date ? live.publishedAt.toISOString() : live.publishedAt,
      live: type === "banners" && live.status === "draft" ? null : live,
      draft: bannerDraft ? { version: 1, data: live, previewToken: "" } : null,
      versions: [],
    });
  }));

  router.patch("/admin/users/:id", requirePermission("user.manage"), asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as { status?: "active"|"disabled"; unlock?: true };
    if (body.status !== "active" && body.status !== "disabled" && body.unlock !== true) {
      throw new ApiError("validation_failed", "Invalid user update");
    }
    if (req.params.id === req.authContext?.userId) {
      throw new ApiError("forbidden", "You cannot change your own account");
    }
    const fields: string[] = [];
    const values: unknown[] = [];
    if (body.status) {
      values.push(body.status);
      fields.push(`status=$${values.length}`);
    }
    if (body.unlock === true) {
      values.push(null);
      fields.push(`"lockedUntil"=$${values.length}`);
      values.push(0);
      fields.push(`"failedLoginCount"=$${values.length}`);
    }
    values.push(req.params.id);
    const result = await db.query<{ id: string }>(
      `update "User" set ${fields.join(",")},"updatedAt"=now() where id=$${values.length} and status is not null returning id`,
      values,
    );
    if (result.rows.length !== 1) throw new ApiError("not_found", "User not found");
    res.status(200).json({ id: result.rows[0]?.id });
  }));

  return router;
}
