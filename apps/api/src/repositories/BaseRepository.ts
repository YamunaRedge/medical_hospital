import type { DatabaseConnection } from "../database/connection.ts";

export abstract class BaseRepository {
  constructor(protected readonly db: DatabaseConnection) {}
}
