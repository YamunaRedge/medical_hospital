import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/express-server.ts"],
  format: ["esm"],
  platform: "node",
  target: "node20",
  sourcemap: true,
  clean: true,
  // Workspace packages ship TypeScript sources, so bundle them into the API build.
  noExternal: [/^@nmh\//],
  external: ["@prisma/client", ".prisma/client"],
});
