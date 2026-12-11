/**
 * `pnpm db:seed:photos`: puts the owner-supplied photos (HOD cut-outs, department heroes, gallery)
 * into the media library without a full re-seed. Safe to run again (see seed/photos.ts).
 */
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { applyPhotos } from "./photos.ts";
import { seedEnvFromProcess } from "./seed.ts";

const env = seedEnvFromProcess();
const db = new PrismaClient({ datasourceUrl: env.ownerUrl });
try {
  const n = await applyPhotos(db, env, fileURLToPath(new URL("../../../", import.meta.url)));
  process.stdout.write(`Photos: ${JSON.stringify(n)}\n`);
  if (n.hodWithout.length) process.stdout.write(`No portrait yet for: ${n.hodWithout.join("; ")} (add a photo to assets/photos/cutouts and PORTRAITS in seed/photos.ts)\n`);
  process.stdout.write("Public pages refresh within a minute (cache TTL).\n");
} catch (e) {
  process.stderr.write(`${(e as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
