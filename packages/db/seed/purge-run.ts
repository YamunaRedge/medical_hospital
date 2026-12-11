/** `pnpm db:purge-mock`: delete every MOCK row (and its stored files); real rows are never touched. */
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { purgeMock } from "./purge.ts";
import { seedEnvFromProcess } from "./seed.ts";

const out = (s: string) => process.stdout.write(`${s}\n`);
const env = seedEnvFromProcess();
try {
  const r = await purgeMock(env.jobsUrl, out);
  if (env.s3 && r.files.length) {
    const s3 = new S3Client({ endpoint: env.s3.endpoint, region: env.s3.region, forcePathStyle: true, credentials: { accessKeyId: env.s3.accessKeyId, secretAccessKey: env.s3.secretAccessKey } });
    for (const f of r.files) await s3.send(new DeleteObjectCommand({ Bucket: f.bucket, Key: f.key })).catch(() => undefined);
  }
  const total = Object.values(r.deleted).reduce((a, b) => a + b, 0);
  out("");
  out(`MOCK purge complete: ${total} rows deleted.`);
  for (const [k, v] of Object.entries(r.deleted).sort()) out(`  ${k.padEnd(22)} ${v}`);
  const kept = Object.entries(r.blocked);
  if (kept.length) out(`Kept (still referenced by real records): ${kept.map(([k, v]) => `${k} ${v}`).join(", ")}`);
  if (r.disabledUsers) out(`Kept MOCK accounts were disabled (no password, no sessions): ${r.disabledUsers}`);
} catch (e) {
  process.stderr.write(`${(e as Error).message}\n`);
  process.exit(1);
}
