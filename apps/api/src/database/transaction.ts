import type { Pool, PoolClient } from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

interface TransactionContext {
  pool: Pool;
  client: PoolClient;
  tail: Promise<void>;
}

const transactionContext = new AsyncLocalStorage<TransactionContext>();

export async function withTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const active = transactionContext.getStore();
  if (active?.pool === pool) {
    const name = `nmh_nested_${randomUUID().replace(/-/g, "")}`;
    const previous = active.tail;
    let release!: () => void;
    active.tail = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      return await withSavepoint(active.client, name, () => work(active.client));
    } finally {
      release();
    }
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    try {
      const result = await transactionContext.run({ pool, client, tail: Promise.resolve() }, () => work(client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    client.release();
  }
}

export async function withSavepoint<T>(client: PoolClient, name: string, work: () => Promise<T>): Promise<T> {
  const safeName = /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : "nmh_savepoint";
  await client.query(`SAVEPOINT ${safeName}`);
  try {
    const result = await work();
    await client.query(`RELEASE SAVEPOINT ${safeName}`);
    return result;
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${safeName}`);
    await client.query(`RELEASE SAVEPOINT ${safeName}`);
    throw error;
  }
}
