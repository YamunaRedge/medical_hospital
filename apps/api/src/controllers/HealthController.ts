import type { Request, Response } from "express";
import type { HealthService } from "../services/HealthService.ts";

export class HealthController {
  constructor(private readonly service: HealthService) {}

  liveness(_req: Request, res: Response): void {
    res.status(200).json({ ...this.service.liveness("foundation"), requestId: undefined });
  }

  async readiness(req: Request, res: Response): Promise<void> {
    const result = await this.service.readiness();
    res.setHeader("cache-control", "no-store");
    res.status(result.status === "ready" ? 200 : 503).json({ ...result, requestId: req.requestId });
  }
}
