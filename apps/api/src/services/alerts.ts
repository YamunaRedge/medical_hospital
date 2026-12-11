/**
 * Staff alert streams over SSE (BUILD_PROMPT 4.3 /v1/stream): reception.alerts, lab.incoming,
 * pharmacy.incoming. The "sse" event consumer publishes to Redis (`<prefix>alerts:<channel>`);
 * every API process fans out to its connected clients. Payloads carry ids and reference codes,
 * never patient names or clinical data.
 */
import type { FastifyReply } from "fastify";
import type { Redis } from "ioredis";
import type { PermissionKey } from "@nmh/contracts";

export const ALERT_CHANNELS = {
  "reception.alerts": "ambulance.manage",
  "lab.incoming": "labreport.read",
  "pharmacy.incoming": "pharmacy.order.read",
} as const satisfies Record<string, PermissionKey>;
export type AlertChannel = keyof typeof ALERT_CHANNELS;

export async function publishAlert(redis: Redis, prefix: string, channel: AlertChannel, alert: { kind: string; sound?: boolean; [k: string]: unknown }): Promise<void> {
  await redis.publish(`${prefix}alerts:${channel}`, JSON.stringify({ ...alert, at: new Date().toISOString() }));
}

export class AlertHub {
  private readonly clients = new Map<string, Set<FastifyReply>>();
  private sub: Redis | null = null;

  constructor(
    private readonly redis: Redis,
    private readonly prefix: string,
  ) {}

  private async ensureSubscribed() {
    if (this.sub) return;
    this.sub = this.redis.duplicate();
    this.sub.on("error", () => undefined);
    await this.sub.psubscribe(`${this.prefix}alerts:*`);
    this.sub.on("pmessage", (_p, channel, message) => {
      const name = channel.slice(`${this.prefix}alerts:`.length);
      for (const reply of this.clients.get(name) ?? []) reply.raw.write(`event: alert\ndata: ${message}\n\n`);
    });
  }

  async attach(channel: AlertChannel, reply: FastifyReply): Promise<void> {
    await this.ensureSubscribed();
    reply.hijack();
    reply.raw.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" });
    reply.raw.write(`retry: 3000\nevent: ready\ndata: {"channel":"${channel}"}\n\n`);
    const set = this.clients.get(channel) ?? new Set<FastifyReply>();
    set.add(reply);
    this.clients.set(channel, set);
    const heartbeat = setInterval(() => reply.raw.write(`: keep-alive\n\n`), 15_000);
    reply.raw.on("close", () => {
      clearInterval(heartbeat);
      set.delete(reply);
    });
  }

  async close(): Promise<void> {
    for (const set of this.clients.values()) for (const r of set) r.raw.end();
    this.clients.clear();
    this.sub?.disconnect();
    this.sub = null;
  }
}
