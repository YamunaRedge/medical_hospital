import { Router } from "express";
import type { HealthController } from "../../controllers/HealthController.ts";
import { asyncHandler } from "../../utils/asyncHandler.ts";

export function createHealthRoutes(controller: HealthController): Router {
  const router = Router();
  router.get("/", asyncHandler(async (req, res) => {
    await Promise.resolve(controller.readiness(req, res));
  }));
  return router;
}
