import { defineConfig } from "vitest/config";

// Legacy integration environment; isolated database execution is required and Docker is not used by local startup.
export default defineConfig({
  test: {
    include: ["test/**/*.int.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
