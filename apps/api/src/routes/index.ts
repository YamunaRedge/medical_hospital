import { Router } from "express";
import type { HealthController } from "../controllers/HealthController.ts";
import type { ExpressEnv } from "../config/env.ts";
import type { DatabaseConnection } from "../database/connection.ts";
import { createHealthRoutes } from "../modules/health/health.routes.ts";
import { createExpressAuthRoutes } from "./express-auth.ts";
import { createExpressAdminRoutes } from "./express-admin.ts";
import { createExpressCareRoutes } from "./express-care.ts";
import { createExpressPatientRoutes } from "./express-patients.ts";
import { createExpressClinicalRoutes } from "./express-clinical.ts";
import { createExpressLabRoutes } from "./express-lab.ts";
import { createExpressPharmacyRoutes } from "./express-pharmacy.ts";

export function createRoutes(controller: HealthController, db: DatabaseConnection, env: ExpressEnv): Router {
  const router = Router();
  router.use("/health", createHealthRoutes(controller));
  router.use(createExpressAuthRoutes(db, env));
  router.use(createExpressCareRoutes(db, env));
  router.use(createExpressPatientRoutes(db, env));
  router.use(createExpressClinicalRoutes(db, env));
  router.use(createExpressLabRoutes(db, env));
  router.use(createExpressPharmacyRoutes(db, env));
  router.use(createExpressAdminRoutes(db, env));
  return router;
}
