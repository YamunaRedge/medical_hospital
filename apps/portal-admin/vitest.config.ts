import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests only (src/**/*.test.ts); the Playwright e2e suite lives in e2e/.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/**/*.test.ts", "src/**/*.test.tsx"] },
});
