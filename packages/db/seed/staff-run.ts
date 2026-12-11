/**
 * `pnpm db:seed:staff`: adds any missing MOCK demo staff account (one per role, see DEMO_STAFF_ROLES)
 * WITHOUT a full re-seed. Existing accounts are never changed. The API must have started once since
 * the role was added (it syncs the roles), otherwise that role is skipped with a message.
 */
import { hash, type Algorithm } from "@node-rs/argon2";
import { PrismaClient } from "@prisma/client";
import { DEMO_STAFF_ROLES, demoStaffUser, seedEnvFromProcess } from "./seed.ts";

const env = seedEnvFromProcess();
const db = new PrismaClient({ datasourceUrl: env.ownerUrl });
try {
  const roles = new Map((await db.role.findMany({ select: { id: true, key: true } })).map((x) => [x.key, x.id]));
  const passwordHash = await hash(env.demoPassword, { algorithm: 2 as Algorithm, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  const added: string[] = [];
  for (const role of DEMO_STAFF_ROLES) {
    const data = demoStaffUser(role);
    if (await db.user.findFirst({ where: { OR: [{ username: data.username }, { email: data.email }] } })) continue;
    const roleId = roles.get(role);
    if (!roleId) {
      process.stdout.write(`Role "${role}" is not in the database yet: start the API once (it syncs roles), then run this again.\n`);
      continue;
    }
    await db.user.create({ data: { ...data, passwordHash, preferredLocale: "en", mock: true, roles: { create: [{ roleId }] } } });
    added.push(data.username);
  }
  process.stdout.write(added.length ? `Added demo staff (MOCK): ${added.join(", ")}\n` : "Demo staff accounts are up to date.\n");
} catch (e) {
  process.stderr.write(`${(e as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
