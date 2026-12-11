/**
 * Consumers with effects outside the database:
 *  - "cache": on content.published, invalidate the public cache tags again (the publish request
 *    already did so after COMMIT; this covers a Redis hiccup at that moment) and ask the public
 *    sites to revalidate their pages (HMAC-signed POST, best effort: a site that is down never
 *    blocks or dead-letters the stream).
 *  - "sse": staff alert streams (reception.alerts with sound for ambulance requests, lab and
 *    pharmacy incoming orders, low feedback scores).
 */
import { createHmac } from "node:crypto";
import type { DomainEvent } from "@nmh/contracts";
import type { Redis } from "ioredis";
import { PublicCache } from "../lib/cache.ts";
import { publishAlert } from "../services/alerts.ts";
import type { ConsumerSpec } from "./consumer.ts";

export interface FanoutOptions {
  redis: Redis;
  prefix: string;
  /** Public site base URLs to tell about publishes. */
  sites: string[];
  revalidateKey: Buffer;
  fetchImpl?: typeof fetch;
  log: { warn(o: object, m: string): void };
}

export function cacheConsumer(o: FanoutOptions): ConsumerSpec {
  const cache = new PublicCache(o.redis, o.prefix);
  const f = o.fetchImpl ?? fetch;
  return {
    name: "cache",
    // The consumer runs afterCommit only for types it handles; the handler just records the event.
    handlers: { "content.published": async () => undefined },
    afterCommit: {
      "content.published": async (e: DomainEvent) => {
        const p = e.payload as { entityType: string; tags: string[] };
        await cache.invalidate(p.tags).catch((err: Error) => o.log.warn({ err: err.message }, "cache re-invalidation failed"));
        const body = JSON.stringify({ tags: p.tags, entityType: p.entityType, eventId: e.id });
        const sig = createHmac("sha256", o.revalidateKey).update(body).digest("hex");
        await Promise.all(
          o.sites.map((site) =>
            f(new URL("/api/revalidate", site), { method: "POST", headers: { "content-type": "application/json", "x-nmh-signature": sig }, body, signal: AbortSignal.timeout(3000) }).catch((err: Error) =>
              o.log.warn({ site, err: err.message }, "site revalidate failed (best effort)"),
            ),
          ),
        );
      },
    },
  };
}

export function sseConsumer(o: FanoutOptions): ConsumerSpec {
  // Alerts are live-only (a client that is not connected does not need old ones): never retried.
  const pub = (ch: Parameters<typeof publishAlert>[2], alert: Parameters<typeof publishAlert>[3]) => publishAlert(o.redis, o.prefix, ch, alert).catch((err: Error) => o.log.warn({ err: err.message }, "alert publish failed"));
  const afterCommit: NonNullable<ConsumerSpec["afterCommit"]> = {
    "ambulance.requested": (e) => pub("reception.alerts", { kind: "ambulance", sound: true, refCode: (e.payload as { refCode: string }).refCode, requestId: (e.payload as { requestId: string }).requestId }),
    "ambulance.status_changed": (e) => pub("reception.alerts", { kind: "ambulance.status", refCode: (e.payload as { refCode: string }).refCode, status: (e.payload as { status: string }).status }),
    "feedback.low_score": (e) => pub("reception.alerts", { kind: "feedback.low", complaintId: (e.payload as { complaintId: string }).complaintId, rating: (e.payload as { rating: number }).rating }),
    "referral.created": (e) => pub("reception.alerts", { kind: "referral", referralId: (e.payload as { referralId: string }).referralId }),
    "order.lab.created": (e) => pub("lab.incoming", { kind: "lab.order", labOrderId: (e.payload as { labOrderId: string }).labOrderId, source: (e.payload as { source: string }).source }),
    "order.pharmacy.created": (e) => pub("pharmacy.incoming", { kind: "pharmacy.order", pharmacyOrderId: (e.payload as { pharmacyOrderId: string }).pharmacyOrderId, source: (e.payload as { source: string }).source }),
    "stock.low": (e) => pub("pharmacy.incoming", { kind: "stock.low", medicineId: (e.payload as { medicineId: string }).medicineId, onHand: (e.payload as { onHand: number }).onHand }),
  };
  return { name: "sse", handlers: Object.fromEntries(Object.keys(afterCommit).map((k) => [k, async () => undefined])), afterCommit };
}
