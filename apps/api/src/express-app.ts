import express, { type Express } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import helmet from "helmet";
import type { Logger } from "pino";
import type { ExpressEnv } from "./config/env.ts";
import type { PgConnection } from "./database/connection.ts";
import { HealthController } from "./controllers/HealthController.ts";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.ts";
import { requestId } from "./middleware/requestId.ts";
import { preparePostgresRateLimiter } from "./middleware/rateLimiter.ts";
import { HealthService } from "./modules/health/health.service.ts";
import { createRoutes } from "./routes/index.ts";
import { foundationOpenApi } from "./docs/openapi.ts";
import { PublicSettingRepository } from "./repositories/PublicSettingRepository.ts";
import { PublicSettingsService } from "./services/PublicSettingsService.ts";
import { PublicSettingsController } from "./controllers/PublicSettingsController.ts";
import { asyncHandler } from "./utils/asyncHandler.ts";
import { PublicCatalogRepository } from "./repositories/PublicCatalogRepository.ts";
import { PublicCatalogService } from "./services/PublicCatalogService.ts";
import { PublicCatalogController } from "./controllers/PublicCatalogController.ts";
import { z } from "zod";
import { validateRequest } from "./middleware/validateRequest.ts";
import { ApiError } from "./utils/ApiError.ts";

export interface ExpressAppOptions {
  env: ExpressEnv;
  db: PgConnection;
  log: Logger;
  startedAt?: number;
}

export function createExpressApp(options: ExpressAppOptions): Express {
  const app = express();
  const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
  const uploadRoot = path.resolve(options.env.LOCAL_STORAGE_PATH);
  const uploadFallbacks: Record<string, string[]> = {
    mainbar: [
      "photos/building-front.webp",
      "photos/web/patient-5.webp",
      "photos/web/operation-theatre-team.webp",
      "photos/web/patient-4.webp",
      "photos/web/ward-beds.webp",
      "photos/web/patient-3.webp",
    ],
    "popup-posters": [
      "photos/web/stethoscope.webp",
      "photos/web/patient-2.webp",
      "photos/web/patient-5.webp",
      "photos/web/x-ray-hand.webp",
      "photos/web/patient-1.webp",
    ],
    homepage: ["photos/building-front.webp"],
    departments: ["photos/web/waiting-area.webp"],
    doctors: ["demo/doctor-1.svg"],
    services: ["demo/svc-diagnostics.svg"],
    gallery: ["photos/web/waiting-area.webp"],
    media: ["photos/web/waiting-area.webp"],
  };
  const sendUploadFallback = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }

    const segments = req.path.split("/").filter(Boolean);
    const folderIndex = segments.findIndex((segment) => Object.hasOwn(uploadFallbacks, segment));
    if (folderIndex < 0) {
      next();
      return;
    }

    const choices = uploadFallbacks[segments[folderIndex]!]!;
    const key = segments.slice(folderIndex + 1).join("/");
    const hash = [...key].reduce((sum, character) => sum + character.charCodeAt(0), 0);
    const assetPath = path.join(repoRoot, "assets", choices[hash % choices.length]!);
    res.sendFile(assetPath, (error) => {
      if (error) next(error);
    });
  };
  app.use("/nmh_uploads", express.static(uploadRoot, {
    fallthrough: true,
    index: false,
    dotfiles: "deny",
  }));
  app.use("/nmh_uploads", sendUploadFallback);
  app.use("/assets/nmh-public", express.static(uploadRoot, {
    fallthrough: true,
    index: false,
    dotfiles: "deny",
  }));
  app.use("/assets/nmh-public", sendUploadFallback);
  app.use("/assets/photos", express.static(path.join(repoRoot, "assets", "photos"), {
    fallthrough: false,
    index: false,
    dotfiles: "deny",
  }));
  app.use("/assets/demo", express.static(path.join(repoRoot, "assets", "demo"), {
    fallthrough: false,
    index: false,
    dotfiles: "deny",
  }));
  const isOriginAllowed = (origin: string | undefined): boolean => {
    if (!origin) return true;
    const configured = options.env.CORS_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean);
    if (configured.includes(origin)) return true;
    if (options.env.NODE_ENV === "development" || options.env.NODE_ENV === "test") {
      return origin === "http://localhost:3110" || origin === "http://127.0.0.1:3110";
    }
    return false;
  };
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(requestId);
  app.use(express.json({ limit: "1mb", strict: true }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use((req, _res, next) => {
    const origin = req.headers.origin;
    if (typeof origin === "string" && origin !== "null" && !isOriginAllowed(origin)) {
      next(new Error("Origin not allowed"));
      return;
    }
    next();
  });
  app.use(cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) callback(null, true);
      else callback(new Error("Origin not allowed"));
    },
    credentials: true,
  }));
  app.use(preparePostgresRateLimiter(null));

  app.use((req, res, next) => {
    const safePath = req.path || "/";
    options.log.info({ method: req.method, url: safePath, requestId: req.requestId }, "express request");
    res.on("finish", () => options.log.info({ method: req.method, url: safePath, status: res.statusCode, requestId: req.requestId }, "express response"));
    next();
  });

  const healthService = new HealthService(options.db, options.startedAt);
  const healthController = new HealthController(healthService);
  const publicSettingsController = new PublicSettingsController(
    new PublicSettingsService(new PublicSettingRepository(options.db)),
  );
  const publicCatalogController = new PublicCatalogController(
    new PublicCatalogService(new PublicCatalogRepository(options.db, options.env.S3_ENDPOINT ?? "/assets", "nmh-public")),
  );

  app.get("/healthz", (req, res) => healthController.liveness(req, res));
  app.get("/readyz", (req, res) => void healthController.readiness(req, res));
  app.get("/openapi.json", (_req, res) => res.status(200).json(foundationOpenApi));
  app.use("/v1", createRoutes(healthController, options.db, options.env));
  app.get("/v1/public/settings", asyncHandler(async (req, res) => {
    await publicSettingsController.get(req, res);
  }));
  app.get("/v1/public/departments", asyncHandler(async (req, res) => {
    await publicCatalogController.departments(req, res);
  }));
  app.get("/v1/public/departments/:slug", validateRequest({
    params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.department(req, res);
  }));
  app.get(
    "/v1/public/doctors",
    validateRequest({
      query: z.object({ department: z.string().regex(/^[a-z0-9-]{1,80}$/).optional() }).strict(),
    }),
    asyncHandler(async (req, res) => {
      await publicCatalogController.doctors(req, res);
    }),
  );
  app.get("/v1/public/doctors/:slug", validateRequest({
    params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.doctor(req, res);
  }));
  app.get("/v1/public/service-categories", asyncHandler(async (req, res) => {
    await publicCatalogController.serviceCategories(req, res);
  }));
  app.get(
    "/v1/public/services",
    validateRequest({
      query: z.object({
        category: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),
        department: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),
      }).strict(),
    }),
    asyncHandler(async (req, res) => {
      await publicCatalogController.services(req, res);
    }),
  );
  app.get("/v1/public/services/:slug", validateRequest({
    params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.serviceDetail(req, res);
  }));
  app.get("/v1/public/lab-categories", asyncHandler(async (req, res) => {
    await publicCatalogController.labCategories(req, res);
  }));
  app.get("/v1/public/lab-tests", validateRequest({
    query: z.object({ category: z.string().regex(/^[a-z0-9-]{1,80}$/).optional() }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.labTests(req, res);
  }));
  app.get("/v1/public/lab-tests/:slug", validateRequest({
    params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.labTest(req, res);
  }));
  app.get("/v1/public/packages", asyncHandler(async (req, res) => {
    await publicCatalogController.packages(req, res);
  }));
  app.get("/v1/public/packages/:slug", validateRequest({
    params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.package(req, res);
  }));
  app.get("/v1/public/gallery", validateRequest({
    query: z.object({
      site: z.enum(["hospital", "college"]).optional(),
      category: z.string().regex(/^[a-z0-9_-]{2,40}$/).optional(),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.gallery(req, res);
  }));
  app.get("/v1/public/schemes", asyncHandler(async (req, res) => { await publicCatalogController.schemes(req, res); }));
  app.get("/v1/public/insurers", asyncHandler(async (req, res) => { await publicCatalogController.insurers(req, res); }));
  app.get("/v1/public/faqs", asyncHandler(async (req, res) => { await publicCatalogController.faqs(req, res); }));
  app.get("/v1/public/banners", asyncHandler(async (req, res) => { await publicCatalogController.banners(req, res); }));
  app.get("/v1/public/camps", asyncHandler(async (req, res) => { await publicCatalogController.camps(req, res); }));
  app.get("/v1/public/camps/:slug", validateRequest({
    params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => { await publicCatalogController.camp(req, res); }));
  app.get("/v1/public/jobs", asyncHandler(async (req, res) => { await publicCatalogController.jobs(req, res); }));
  app.get("/v1/public/jobs/:slug", validateRequest({
    params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => { await publicCatalogController.job(req, res); }));
  app.get("/v1/public/testimonials", asyncHandler(async (req, res) => { await publicCatalogController.testimonials(req, res); }));
  app.get("/v1/public/accreditations", asyncHandler(async (req, res) => { await publicCatalogController.accreditations(req, res); }));
  app.get("/v1/public/features", asyncHandler(async (req, res) => { await publicCatalogController.features(req, res); }));
  app.get("/v1/public/pages/:key", validateRequest({
    params: z.object({ key: z.string().regex(/^[a-z0-9_.-]{2,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.page(req, res);
  }));
  app.get("/v1/public/opd/today", validateRequest({
    query: z.object({ department: z.string().regex(/^[a-z0-9-]{1,80}$/).optional() }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.opdToday(req, res);
  }));
  app.get("/v1/public/search", validateRequest({
    query: z.object({
      q: z.string().trim().min(2).max(80),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }).strict(),
  }), asyncHandler(async (req, res) => { await publicCatalogController.search(req, res); }));
  app.get("/v1/public/search/suggest", validateRequest({
    query: z.object({ q: z.string().trim().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => { await publicCatalogController.searchSuggest(req, res); }));
  app.get("/v1/public/medicine-forms", asyncHandler(async (req, res) => {
    await publicCatalogController.medicineForms(req, res);
  }));
  app.get("/v1/public/medicines", validateRequest({
    query: z.object({
      form: z.string().regex(/^[a-z0-9_-]{1,40}$/).optional(),
      q: z.string().max(100).optional(),
      rx: z.enum(["true", "false"]).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      cursor: z.string().max(100).optional(),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.medicines(req, res);
  }));
  app.get("/v1/public/medicines/:slug", validateRequest({
    params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    await publicCatalogController.medicine(req, res);
  }));
  app.get("/v1/bloodbank/stock", asyncHandler(async (req, res) => {
    await publicCatalogController.bloodStock(req, res);
  }));
  app.get("/v1/public/consent-notices", asyncHandler(async (req, res) => {
    await publicCatalogController.consentNotices(req, res);
  }));
  app.get("/v1/patients/consent-notices", asyncHandler(async (req, res) => {
    await publicCatalogController.consentNotices(req, res);
  }));
  app.get("/v1/appointments/ref/:ref", validateRequest({
    params: z.object({ ref: z.string().regex(/^[A-Z0-9]{5,12}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    const result = await options.db.query<{
      id: string;
      referenceCode: string;
      doctorId: string | null;
      slotStart: Date;
      status: string;
    }>(`
      select id,"referenceCode","doctorId","slotStart",status
      from "Appointment"
      where "referenceCode"=$1
      limit 1
    `, [String(req.params.ref).toUpperCase()]);
    if (result.rows.length !== 1) throw new ApiError("not_found", "Appointment not found");
    const row = result.rows[0]!;
    res.status(200).json({
      id: row.id,
      referenceCode: row.referenceCode,
      doctorId: row.doctorId,
      slotStart: row.slotStart.toISOString(),
      status: row.status,
    });
  }));
  app.post("/v1/appointments/:id/cancel", validateRequest({
    params: z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/) }).strict(),
  }), asyncHandler(async (req, res) => {
    const result = await options.db.query<{
      id: string;
      referenceCode: string;
      doctorId: string | null;
      slotStart: Date;
      status: string;
    }>(`
      update "Appointment"
      set status='cancelled',"cancelledAt"=now(),"activeSlot"=null,"cancelReason"='cancelled by reference lookup', "updatedAt"=now()
      where id=$1 and status='booked'
      returning id,"referenceCode","doctorId","slotStart",status
    `, [req.params.id]);
    if (result.rows.length !== 1) throw new ApiError("not_found", "Appointment not found or not cancellable");
    const row = result.rows[0]!;
    res.status(200).json({
      id: row.id,
      referenceCode: row.referenceCode,
      doctorId: row.doctorId,
      slotStart: row.slotStart.toISOString(),
      status: row.status,
    });
  }));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
