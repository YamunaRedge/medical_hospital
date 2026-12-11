/**
 * `pnpm db:seed:pages`: brings the MOCK information-page text (seed/pages.ts) and the MOCK public
 * settings (seed/content.ts) up to date WITHOUT a full re-seed: a full seed must purge MOCK rows,
 * which real records (orders, bookings) may still reference.
 *  - a MOCK page or block is updated in place; a missing one is created as MOCK;
 *  - a block or setting an editor changed (not MOCK) is never touched;
 *  - a missing public setting is added as MOCK; an existing one is left alone.
 */
import { PrismaClient } from "@prisma/client";
import { DEPARTMENT_CONDITIONS } from "./conditions.ts";
import { PUBLIC_SETTINGS } from "./content.ts";
import { SITE_PAGES } from "./pages.ts";
import { seedEnvFromProcess } from "./seed.ts";

const env = seedEnvFromProcess();
const db = new PrismaClient({ datasourceUrl: env.ownerUrl });
const now = new Date();
const n = { pagesCreated: 0, pagesUpdated: 0, blocksCreated: 0, blocksUpdated: 0, blocksKept: 0, settingsAdded: 0, conditionsSet: 0 };
try {
  for (const p of SITE_PAGES) {
    const page = await db.page.findUnique({ where: { key: p.key } });
    const pageId = page
      ? (page.mock ? (await db.page.update({ where: { id: page.id }, data: { titleEn: p.titleEn, titleTe: p.titleTe } }), n.pagesUpdated++, page.id) : page.id)
      : (n.pagesCreated++, (await db.page.create({ data: { key: p.key, site: "hospital", titleEn: p.titleEn, titleTe: p.titleTe, status: "published", publishedAt: now, mock: true } })).id);
    for (const [i, b] of p.blocks.entries()) {
      const row = await db.contentBlock.findUnique({ where: { key: b.key } });
      if (!row) {
        await db.contentBlock.create({ data: { key: b.key, pageId, type: b.type, te: b.te, en: b.en, sortOrder: i, status: "published", publishedAt: now, mock: true } });
        n.blocksCreated++;
      } else if (row.mock) {
        if (row.te !== b.te || row.en !== b.en || row.type !== b.type || row.sortOrder !== i) {
          await db.contentBlock.update({ where: { id: row.id }, data: { te: b.te, en: b.en, type: b.type, sortOrder: i } });
          n.blocksUpdated++;
        }
      } else n.blocksKept++;
    }
  }
  for (const [key, value] of PUBLIC_SETTINGS) {
    if (await db.setting.findUnique({ where: { key } })) continue;
    await db.setting.create({ data: { key, value: value as never, isPublic: true, mock: true } });
    n.settingsAdded++;
  }
  // Department-specific "conditions we treat" (MOCK departments only; an edited department is left alone).
  for (const [slug, list] of Object.entries(DEPARTMENT_CONDITIONS)) {
    const d = await db.department.findUnique({ where: { slug }, select: { id: true, mock: true } });
    if (!d?.mock) continue;
    await db.department.update({ where: { id: d.id }, data: { conditions: list.map(([en, te]) => ({ en, te })) } });
    n.conditionsSet++;
  }
  process.stdout.write(`Information pages and public settings are up to date: ${JSON.stringify(n)}\n`);
  process.stdout.write("Public pages refresh within a minute (cache TTL), or at once after a publish from the admin portal.\n");
} finally {
  await db.$disconnect();
}
