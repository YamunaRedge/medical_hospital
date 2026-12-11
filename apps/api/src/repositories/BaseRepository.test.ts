import { describe, expect, it, vi } from "vitest";
import type { DatabaseConnection } from "../database/connection.ts";
import { BaseRepository } from "./BaseRepository.ts";

class TestRepository extends BaseRepository {
  findById(id: string) {
    return this.db.query("SELECT * FROM test_table WHERE id = $1", [id]);
  }
}

describe("BaseRepository", () => {
  it("passes parameterized SQL and values to the database connection", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "abc" }], rowCount: 1 });
    const db = { query } as unknown as DatabaseConnection;
    const repository = new TestRepository(db);
    await repository.findById("abc");
    expect(query).toHaveBeenCalledWith("SELECT * FROM test_table WHERE id = $1", ["abc"]);
  });
});
