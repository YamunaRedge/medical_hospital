/**
 * Search across published departments, doctors, services, lab tests and FAQs.
 *   1. synonyms   SearchSynonym terms (Telugu, English and transliterations such as
 *                 "gunde doctor"), matched by trigram word similarity, point at a target slug
 *   2. full text  to_tsvector('simple', ...) expression indexes (migration 20261108): no stemming,
 *                 so Telugu and English words both match
 *   3. fuzzy      pg_trgm word similarity on the names (typos, partial words, transliteration)
 * One SQL statement per type, all parameterised. Results are cached briefly (tag "search").
 * Medicines join in M4 with the pharmacy module.
 */
import { Prisma } from "@nmh/db";
import type { Deps } from "../deps.ts";
import type { PublicCache } from "../lib/cache.ts";

export type HitType = "department" | "doctor" | "service" | "labtest" | "faq";
export interface Hit {
  type: HitType;
  id: string;
  slug: string | null;
  titleTe: string;
  titleEn: string;
  score: number;
  via: "synonym" | "fulltext" | "fuzzy";
}

const ALL: HitType[] = ["department", "doctor", "service", "labtest", "faq"];

/** Table, columns and FTS expression per type (fixed identifiers, never user input). */
const SQL: Record<HitType, { table: string; te: string; en: string; slug: string; fts: string }> = {
  department: { table: `"Department"`, te: `"nameTe"`, en: `"nameEn"`, slug: `"slug"`, fts: `to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("summaryEn", '') || ' ' || coalesce("summaryTe", ''))` },
  doctor: { table: `"Doctor"`, te: `"nameTe"`, en: `"nameEn"`, slug: `"slug"`, fts: `to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("designationEn", '') || ' ' || coalesce("designationTe", '') || ' ' || coalesce("qualificationsEn", ''))` },
  service: { table: `"Service"`, te: `"nameTe"`, en: `"nameEn"`, slug: `"slug"`, fts: `to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("summaryEn", '') || ' ' || coalesce("summaryTe", ''))` },
  labtest: { table: `"LabTest"`, te: `"nameTe"`, en: `"nameEn"`, slug: `"slug"`, fts: `to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("code", ''))` },
  faq: { table: `"Faq"`, te: `"questionTe"`, en: `"questionEn"`, slug: `NULL`, fts: `to_tsvector('simple', coalesce("questionEn", '') || ' ' || coalesce("questionTe", '') || ' ' || coalesce("answerEn", '') || ' ' || coalesce("answerTe", ''))` },
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export class SearchService {
  constructor(
    private readonly deps: Deps,
    private readonly cache: PublicCache,
  ) {}

  async search(rawQ: string, types: HitType[] = ALL, limit = 10): Promise<{ q: string; hits: Hit[]; tookMs: number; cached: boolean }> {
    const started = performance.now();
    const q = rawQ.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 100);
    const key = `search:${types.join(",")}:${limit}:${q}`;
    const [hits, cached] = await this.cache.wrap(key, ["search", "departments", "doctors", "services", "labtests", "faqs"], () => this.run(q, types, limit));
    return { q, hits, tookMs: Math.round((performance.now() - started) * 10) / 10, cached };
  }

  private async run(q: string, types: HitType[], limit: number): Promise<Hit[]> {
    const like = `%${escapeLike(q)}%`;
    const prefix = `${escapeLike(q)}%`;
    const [synonymHits, ...direct] = await Promise.all([this.synonyms(q, types), ...types.map((t) => this.direct(t, q, like, prefix, limit))]);
    const byKey = new Map<string, Hit>();
    for (const h of [...synonymHits, ...direct.flat()]) {
      const k = `${h.type}:${h.id}`;
      const prev = byKey.get(k);
      if (!prev || h.score > prev.score) byKey.set(k, h);
    }
    return [...byKey.values()].sort((a, b) => b.score - a.score || a.titleEn.localeCompare(b.titleEn)).slice(0, limit);
  }

  /** Synonym terms -> published targets. A synonym hit ranks above direct matches. */
  private async synonyms(q: string, types: HitType[]): Promise<Hit[]> {
    const wanted = types.filter((t) => t !== "faq");
    if (!wanted.length) return [];
    const rows = await this.deps.db.$queryRaw<{ targetType: HitType; targetSlug: string; score: number }[]>`
      SELECT "targetType", "targetSlug", MAX(GREATEST(similarity("term", ${q}), word_similarity("term", ${q}), word_similarity(${q}, "term")))::float8 AS score
      FROM "SearchSynonym"
      WHERE "targetType" = ANY(${wanted}::text[])
        AND ("term" % ${q} OR "term" <% ${q} OR ${q} <% "term" OR ${q} LIKE '%' || "term" || '%')
      GROUP BY "targetType", "targetSlug"
      ORDER BY score DESC
      LIMIT 10`;
    const out: Hit[] = [];
    for (const r of rows) {
      const s = SQL[r.targetType];
      if (!s) continue;
      const found = await this.deps.db.$queryRaw<{ id: string; slug: string | null; te: string; en: string }[]>(
        Prisma.sql`SELECT id, ${Prisma.raw(s.slug)} AS slug, ${Prisma.raw(s.te)} AS te, ${Prisma.raw(s.en)} AS en FROM ${Prisma.raw(s.table)} WHERE status = 'published' AND ${Prisma.raw(s.slug)} = ${r.targetSlug} LIMIT 1`,
      );
      const f = found[0];
      if (f) out.push({ type: r.targetType, id: f.id, slug: f.slug, titleTe: f.te, titleEn: f.en, score: 2 + Number(r.score), via: "synonym" });
    }
    return out;
  }

  private async direct(t: HitType, q: string, like: string, prefix: string, limit: number): Promise<Hit[]> {
    const s = SQL[t];
    const te = Prisma.raw(s.te);
    const en = Prisma.raw(s.en);
    const fts = Prisma.raw(s.fts);
    const rows = await this.deps.db.$queryRaw<{ id: string; slug: string | null; te: string; en: string; fuzzy: number; fulltext: boolean; isprefix: boolean }[]>(Prisma.sql`
      SELECT id, ${Prisma.raw(s.slug)} AS slug, ${te} AS te, ${en} AS en,
             GREATEST(word_similarity(${q}, ${en}), word_similarity(${q}, ${te}), similarity(${en}, ${q}), similarity(${te}, ${q}))::float8 AS fuzzy,
             (${fts} @@ websearch_to_tsquery('simple', ${q})) AS fulltext,
             (lower(${en}) LIKE ${prefix} OR ${te} LIKE ${prefix}) AS isprefix
      FROM ${Prisma.raw(s.table)}
      WHERE status = 'published'
        AND (${q} <% ${en} OR ${q} <% ${te} OR ${en} ILIKE ${like} OR ${te} ILIKE ${like} OR ${fts} @@ websearch_to_tsquery('simple', ${q}))
      ORDER BY fuzzy DESC
      LIMIT ${limit}`);
    return rows.map((r) => ({
      type: t,
      id: r.id,
      slug: r.slug,
      titleTe: r.te,
      titleEn: r.en,
      score: Number(r.fuzzy) + (r.fulltext ? 0.5 : 0) + (r.isprefix ? 0.3 : 0),
      via: r.fulltext ? "fulltext" : "fuzzy",
    }));
  }
}

/** Shipped default synonyms (product configuration, not mock data). Targets are department slugs. */
export const DEFAULT_SYNONYMS: { term: string; locale: "te" | "en"; targetType: "department"; targetSlug: string }[] = [
  { term: "heart doctor", locale: "en", targetType: "department", targetSlug: "cardiology" },
  { term: "heart specialist", locale: "en", targetType: "department", targetSlug: "cardiology" },
  { term: "heart", locale: "en", targetType: "department", targetSlug: "cardiology" },
  { term: "gunde doctor", locale: "te", targetType: "department", targetSlug: "cardiology" },
  { term: "గుండె డాక్టర్", locale: "te", targetType: "department", targetSlug: "cardiology" },
  { term: "గుండె వైద్యులు", locale: "te", targetType: "department", targetSlug: "cardiology" },
  { term: "bone doctor", locale: "en", targetType: "department", targetSlug: "orthopaedics" },
  { term: "emukala doctor", locale: "te", targetType: "department", targetSlug: "orthopaedics" },
  { term: "ఎముకల డాక్టర్", locale: "te", targetType: "department", targetSlug: "orthopaedics" },
  { term: "child doctor", locale: "en", targetType: "department", targetSlug: "paediatrics" },
  { term: "pillala doctor", locale: "te", targetType: "department", targetSlug: "paediatrics" },
  { term: "పిల్లల డాక్టర్", locale: "te", targetType: "department", targetSlug: "paediatrics" },
  { term: "pregnancy", locale: "en", targetType: "department", targetSlug: "obstetrics-gynaecology" },
  { term: "garbham", locale: "te", targetType: "department", targetSlug: "obstetrics-gynaecology" },
  { term: "గర్భం", locale: "te", targetType: "department", targetSlug: "obstetrics-gynaecology" },
  { term: "kidney", locale: "en", targetType: "department", targetSlug: "nephrology" },
  { term: "kidney doctor", locale: "en", targetType: "department", targetSlug: "nephrology" },
  { term: "మూత్రపిండాలు", locale: "te", targetType: "department", targetSlug: "nephrology" },
  { term: "brain doctor", locale: "en", targetType: "department", targetSlug: "neurology" },
  { term: "nerve doctor", locale: "en", targetType: "department", targetSlug: "neurology" },
  { term: "మెదడు డాక్టర్", locale: "te", targetType: "department", targetSlug: "neurology" },
  { term: "skin doctor", locale: "en", targetType: "department", targetSlug: "dermatology" },
  { term: "చర్మ వైద్యులు", locale: "te", targetType: "department", targetSlug: "dermatology" },
  { term: "eye doctor", locale: "en", targetType: "department", targetSlug: "ophthalmology" },
  { term: "కంటి డాక్టర్", locale: "te", targetType: "department", targetSlug: "ophthalmology" },
  { term: "sugar", locale: "en", targetType: "department", targetSlug: "endocrinology" },
  { term: "diabetes", locale: "en", targetType: "department", targetSlug: "endocrinology" },
  { term: "షుగర్", locale: "te", targetType: "department", targetSlug: "endocrinology" },
  { term: "ent", locale: "en", targetType: "department", targetSlug: "ent" },
  { term: "చెవి ముక్కు గొంతు", locale: "te", targetType: "department", targetSlug: "ent" },
];

export async function ensureSynonyms(db: Deps["db"]): Promise<number> {
  const r = await db.searchSynonym.createMany({ data: DEFAULT_SYNONYMS, skipDuplicates: true });
  return r.count;
}
