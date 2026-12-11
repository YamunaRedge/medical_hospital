import { Pool, type PoolConfig, type QueryResult, type QueryResultRow } from "pg";

export interface DatabaseConnection {
  query<T extends QueryResultRow = QueryResultRow>(text: string, values?: readonly unknown[]): Promise<QueryResult<T>>;
  end(): Promise<void>;
  isConfigured(): boolean;
}

export class PgConnection implements DatabaseConnection {
  private readonly pool: Pool | null;
  constructor(config: PoolConfig | null) {
    this.pool = config ? new Pool(config) : null;
    this.pool?.on("error", () => {
      // Pool idle-client failures are surfaced through health/query checks; do not leak credentials or crash.
    });
  }

  isConfigured(): boolean {
    return this.pool !== null;
  }

  async query<T extends QueryResultRow = QueryResultRow>(text: string, values?: readonly unknown[]): Promise<QueryResult<T>> {
    if (!this.pool) throw new Error("Database is not configured");
    return this.pool.query(text, values ? [...values] : undefined);
  }

  async end(): Promise<void> {
    await this.pool?.end();
  }

  getPool(): Pool | null {
    return this.pool;
  }
}
