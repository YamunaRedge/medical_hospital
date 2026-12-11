/**
 * Read-through cache for public endpoints, on Redis, with tag invalidation.
 *   key  = <prefix>pc:<route+query hash>, value = JSON, TTL 10 minutes (safety net only)
 *   tags = <prefix>pt:<tag> sets of keys; invalidate(tag) deletes every key in the set
 * Publishing content invalidates its tags synchronously right after COMMIT, so a public read
 * never serves pre-publish data once the publish request has returned. Redis errors fall back
 * to the database (the cache is an optimisation, never a dependency).
 */
import { createHash } from "node:crypto";
import type { Redis } from "ioredis";

export class PublicCache {
  constructor(
    private readonly redis: Redis,
    private readonly prefix: string,
    private readonly ttlSec = 600,
  ) {}

  private key(id: string) {
    return `${this.prefix}pc:${createHash("sha1").update(id).digest("hex")}`;
  }

  /** Returns [value, hit]. */
  async wrap<T>(id: string, tags: readonly string[], load: () => Promise<T>): Promise<[T, boolean]> {
    const key = this.key(id);
    try {
      const raw = await this.redis.get(key);
      if (raw !== null) return [JSON.parse(raw) as T, true];
    } catch {
      return [await load(), false];
    }
    const value = await load();
    try {
      const m = this.redis.multi().set(key, JSON.stringify(value), "EX", this.ttlSec);
      for (const t of tags) m.sadd(`${this.prefix}pt:${t}`, key).expire(`${this.prefix}pt:${t}`, this.ttlSec * 2);
      await m.exec();
    } catch {
      /* cache write failures are not request failures */
    }
    return [value, false];
  }

  async invalidate(tags: readonly string[]): Promise<number> {
    let removed = 0;
    for (const t of tags) {
      const setKey = `${this.prefix}pt:${t}`;
      const keys = await this.redis.smembers(setKey);
      if (keys.length) removed += await this.redis.del(...keys);
      await this.redis.del(setKey);
    }
    return removed;
  }
}

/** Which public data a change to an entity type can alter. */
export const CACHE_TAGS: Record<string, readonly string[]> = {
  Department: ["departments", "doctors", "services", "opd", "search"],
  Doctor: ["doctors", "departments", "services", "opd", "search"],
  Service: ["services", "departments", "search"],
  Package: ["packages"],
  LabTest: ["labtests", "packages", "services", "search"],
  Scheme: ["schemes"],
  Insurer: ["insurers"],
  Faq: ["faqs", "search"],
  Banner: ["banners"],
  GalleryItem: ["gallery"],
  Camp: ["camps"],
  Job: ["jobs"],
  ContentBlock: ["content"],
  Page: ["content"],
  ServiceCategory: ["services"],
  LabCategory: ["labtests"],
  DoctorSchedule: ["opd", "doctors"],
  DoctorLeave: ["opd", "doctors"],
  Holiday: ["opd"],
  MediaAsset: ["departments", "doctors", "services", "packages", "banners", "gallery", "camps", "schemes", "insurers"],
  SearchSynonym: ["search"],
  Medicine: ["medicines"],
  Testimonial: ["testimonials"],
  Accreditation: ["accreditations"],
};
