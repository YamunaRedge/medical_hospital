import { Pool, type PoolConfig, type QueryResult, type QueryResultRow } from "pg";

export interface DatabaseConnection {
  query<T extends QueryResultRow = QueryResultRow>(text: string, values?: readonly unknown[]): Promise<QueryResult<T>>;
  end(): Promise<void>;
  isConfigured(): boolean;
}

export function safeDatabaseErrorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = error.code;
    if (typeof code === "string" && /^[A-Za-z0-9_]+$/.test(code)) return code;
  }
  if (error instanceof Error && /^[A-Za-z][A-Za-z0-9_]*$/.test(error.name)) return error.name;
  return "DATABASE_ERROR";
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
