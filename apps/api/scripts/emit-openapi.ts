/**
 * Writes the OpenAPI document to packages/sdk/openapi.json without starting a
 * server or touching any database. Probes are never called during generation.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildApp } from "../src/app.ts";
import { offlineDeps } from "../src/offline-deps.ts";

const notDuringGeneration = async () => {
  throw new Error("dependency probes are not available during OpenAPI generation");
};

const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")) as { version: string };
const app = await buildApp({ version: pkg.version, docs: false, probes: { database: notDuringGeneration, redis: notDuringGeneration }, deps: offlineDeps() });
await app.ready();

/** Stable key order so the generated file only changes when the API changes. */
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sortKeys)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]))
      : v;

const out = fileURLToPath(new URL("../../../packages/sdk/openapi.json", import.meta.url));
writeFileSync(out, JSON.stringify(sortKeys(app.swagger()), null, 2) + "\n", "utf8");
await app.close();
await app.deps.db.$disconnect();
app.deps.redis.disconnect();
console.log(`OpenAPI written to ${out}`);
