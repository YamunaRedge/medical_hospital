import { defineConfig } from "vitest/config";

// Integration tests need the real Postgres from docker-compose.yml.
export default defineConfig({
  test: {
    include: ["src/**/*.int.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
