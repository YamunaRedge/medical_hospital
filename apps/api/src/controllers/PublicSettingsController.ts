import type { Request, Response } from "express";
import type { PublicSettingsService } from "../services/PublicSettingsService.ts";

export class PublicSettingsController {
  constructor(private readonly service: PublicSettingsService) {}

  async get(_req: Request, res: Response): Promise<void> {
    const result = await this.service.getPublicSettings();
    res.status(200).setHeader("cache-control", "no-store").json(result);
  }
}
