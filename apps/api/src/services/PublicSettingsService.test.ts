import { describe, expect, it, vi } from "vitest";
import type { DatabaseConnection } from "../database/connection.ts";
import { PublicSettingRepository } from "../repositories/PublicSettingRepository.ts";
import { PublicSettingsService } from "./PublicSettingsService.ts";

describe("PublicSettingsService", () => {
  it("returns public rows in the existing {settings} contract", async () => {
    const db = {
      query: vi.fn().mockResolvedValue({
        rows: [
          { key: "phones.emergency", value: "108" },
          { key: "timings.opd", value: { te: "ఉదయం", en: "Morning" } },
        ],
      }),
    } as unknown as DatabaseConnection;
    const service = new PublicSettingsService(new PublicSettingRepository(db));
    await expect(service.getPublicSettings()).resolves.toEqual({
      settings: {
        "phones.emergency": "108",
        "timings.opd": { te: "ఉదయం", en: "Morning" },
      },
    });
  });

  it("filters at SQL level for public and unencrypted settings", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    await new PublicSettingsService(new PublicSettingRepository(db)).getPublicSettings();
    expect(db.query).toHaveBeenCalledWith(
      'SELECT "key", "value" FROM "Setting" WHERE "isPublic" = true AND "encrypted" = false ORDER BY "key" ASC',
    );
  });
});
