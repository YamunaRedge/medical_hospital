import type { PublicSettingRepository } from "../repositories/PublicSettingRepository.ts";

export class PublicSettingsService {
  constructor(private readonly repository: PublicSettingRepository) {}

  async getPublicSettings(): Promise<{ settings: Record<string, unknown> }> {
    const rows = await this.repository.listPublic();
    return { settings: Object.fromEntries(rows.map((row) => [row.key, row.value])) };
  }
}
