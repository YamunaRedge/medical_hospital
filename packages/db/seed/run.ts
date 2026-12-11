/** `pnpm db:seed`: purge existing MOCK rows, insert the MOCK data set, print the counts. */
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { applyPhotos } from "./photos.ts";
import { seed, seedEnvFromProcess, VOLUMES } from "./seed.ts";

const out = (s: string) => process.stdout.write(`${s}\n`);
const env = seedEnvFromProcess();
const t0 = Date.now();
try {
  const counts = await seed(env);
  // Owner-supplied photos (HOD portraits, department heroes, gallery) on top of the MOCK set.
  const pdb = new PrismaClient({ datasourceUrl: env.ownerUrl });
  try {
    const p = await applyPhotos(pdb, env, fileURLToPath(new URL("../../../", import.meta.url)));
    counts["Photos (owner)"] = p.uploaded;
  } finally {
    await pdb.$disconnect();
  }
  out("");
  out("MOCK seed complete. Rows created:");
  for (const [k, v] of Object.entries(counts).sort()) out(`  ${k.padEnd(22)} ${v}`);
  out("");
  out(`Schemes + insurers: ${(counts.Scheme ?? 0) + (counts.Insurer ?? 0)}. Took ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
  out("Demo staff (MOCK; password SEED_DEMO_PASSWORD or the default in README): demo.reception, demo.doctor, demo.lab, demo.pharmacist, demo.billing, demo.referrer, demo.contenteditor, demo.admin");
  const short = Object.entries(VOLUMES).filter(([k, v]) => (counts[k] ?? 0) < v);
  if (short.length) {
    process.stderr.write(`Below the stated volumes: ${short.map(([k]) => k).join(", ")}\n`);
    process.exit(1);
  }
} catch (e) {
  process.stderr.write(`${(e as Error).message}\n`);
  process.exit(1);
}
