import { BaseRepository } from "./BaseRepository.ts";
import type { PublicSetting } from "../models/PublicSetting.ts";

export class PublicSettingRepository extends BaseRepository {
  async listPublic(): Promise<PublicSetting[]> {
    const result = await this.db.query<{ key: string; value: unknown }>(
      'SELECT "key", "value" FROM "Setting" WHERE "isPublic" = true AND "encrypted" = false ORDER BY "key" ASC',
    );
    return result.rows.map((row) => ({ key: row.key, value: row.value }));
  }
}
