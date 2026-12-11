/**
 * "analytics" consumer (flow 13: analytics derive from the same events). Each event adds to a
 * DailyRollup counter for its Asia/Kolkata day; the consumer's ProcessedEvent row makes every
 * increment exactly-once. Money metrics are integer paise (valuePaise), counts use value.
 * Rates that need the whole day (no-show rate, waiting time) come from the nightly rollup.
 */
import { randomUUID } from "node:crypto";
import type { DomainEvent, EventType } from "@nmh/contracts";
import { Prisma, type PrismaClient } from "@nmh/db";
import type { ConsumerSpec, Handler } from "./consumer.ts";

type Tx = Prisma.TransactionClient;

export const istDay = (iso: string | Date) => new Date(`${new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)}T00:00:00Z`);

export async function bump(tx: Tx, metric: string, dimension: string, date: Date, by: { count?: number; paise?: number }) {
  if (by.paise !== undefined) {
    await tx.$executeRaw`INSERT INTO "DailyRollup" (id, metric, dimension, date, "valuePaise", "updatedAt") VALUES (${randomUUID()}, ${metric}, ${dimension}, ${date}, ${BigInt(by.paise)}, now())
      ON CONFLICT (metric, dimension, date) DO UPDATE SET "valuePaise" = "DailyRollup"."valuePaise" + EXCLUDED."valuePaise", "updatedAt" = now()`;
  } else {
    await tx.$executeRaw`INSERT INTO "DailyRollup" (id, metric, dimension, date, value, "updatedAt") VALUES (${randomUUID()}, ${metric}, ${dimension}, ${date}, ${by.count ?? 1}, now())
      ON CONFLICT (metric, dimension, date) DO UPDATE SET value = "DailyRollup".value + EXCLUDED.value, "updatedAt" = now()`;
  }
}

const day = (e: DomainEvent) => istDay(e.createdAt || new Date());
const p = <T>(e: DomainEvent) => e.payload as T;

const handlers: Partial<Record<EventType, Handler>> = {
  "appointment.created": (tx, e) => bump(tx, "bookings", p<{ source: string }>(e).source, day(e), {}),
  "appointment.cancelled": (tx, e) => bump(tx, "cancellations", p<{ by: string }>(e).by, day(e), {}),
  "appointment.checked_in": (tx, e) => bump(tx, "checkins", "", day(e), {}),
  "visit.started": async (tx, e) => {
    const dept = await tx.department.findUnique({ where: { id: p<{ departmentId: string }>(e).departmentId }, select: { slug: true } });
    await bump(tx, "footfall", dept?.slug ?? "", day(e), {});
    await bump(tx, "footfall", "", day(e), {});
  },
  "visit.completed": (tx, e) => bump(tx, "visits_completed", "", day(e), {}),
  "order.lab.created": (tx, e) => bump(tx, "lab_orders", p<{ source: string }>(e).source, day(e), {}),
  "order.pharmacy.created": (tx, e) => bump(tx, "pharmacy_orders", p<{ source: string }>(e).source, day(e), {}),
  "lab.report.released": (tx, e) => bump(tx, "lab_reports_released", "", day(e), {}),
  "pharmacy.order.collected": (tx, e) => bump(tx, "pharmacy_revenue", "", day(e), { paise: p<{ amountPaise: number }>(e).amountPaise }),
  "payment.succeeded": async (tx, e) => {
    const x = p<{ amountPaise: number; method: string; billId: string }>(e);
    await bump(tx, "revenue", x.method, day(e), { paise: x.amountPaise });
    await bump(tx, "revenue", "", day(e), { paise: x.amountPaise });
    // Test revenue: the paid share of a bill's test and package lines, attributed to this payment.
    const lines = await tx.billLine.groupBy({ by: ["type"], where: { billId: x.billId }, _sum: { amountPaise: true } });
    const total = lines.reduce((a, l) => a + (l._sum.amountPaise ?? 0), 0);
    const lab = lines.filter((l) => l.type === "test" || l.type === "package").reduce((a, l) => a + (l._sum.amountPaise ?? 0), 0);
    if (total > 0 && lab > 0) await bump(tx, "lab_revenue", "", day(e), { paise: Math.round((x.amountPaise * lab) / total) });
  },
  "payment.refunded": (tx, e) => bump(tx, "refunds", "", day(e), { paise: p<{ amountPaise: number }>(e).amountPaise }),
  "store.order.created": (tx, e) => bump(tx, "store_orders", p<{ kind: string }>(e).kind, day(e), {}),
  "ambulance.requested": (tx, e) => bump(tx, "ambulance_requests", "", day(e), {}),
  "referral.created": (tx, e) => bump(tx, "referrals", "", day(e), {}),
  "feedback.received": async (tx, e) => {
    await bump(tx, "feedback", "", day(e), {});
    await bump(tx, "feedback_rating_sum", "", day(e), { count: p<{ rating: number }>(e).rating });
  },
  "feedback.low_score": (tx, e) => bump(tx, "feedback_low", "", day(e), {}),
  "admissions.enquiry.created": (tx, e) => bump(tx, "admissions_enquiries", "", day(e), {}),
  "admissions.application.submitted": (tx, e) => bump(tx, "admissions_applications", "", day(e), {}),
};

export function analyticsConsumer(): ConsumerSpec {
  return { name: "analytics", handlers };
}

/**
 * Nightly (and on-demand) rollup of whole-day rates for one IST date: no-show rate among
 * appointments of that day, and the median wait from token issue to call.
 */
export async function nightlyRollup(db: PrismaClient, date: string): Promise<void> {
  const d = new Date(`${date}T00:00:00Z`);
  const from = new Date(`${date}T00:00:00+05:30`);
  const to = new Date(from.getTime() + 86_400_000);
  const [total, noShow, waits] = await Promise.all([
    db.appointment.count({ where: { slotStart: { gte: from, lt: to }, status: { not: "cancelled" } } }),
    db.appointment.count({ where: { slotStart: { gte: from, lt: to }, status: "no_show" } }),
    db.$queryRaw<{ p50: number | null }[]>`SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM ("calledAt" - "issuedAt"))) AS p50 FROM "QueueToken" WHERE "serviceDate" = ${d} AND "calledAt" IS NOT NULL`,
  ]);
  const set = async (metric: string, value: number) => {
    await db.$executeRaw`INSERT INTO "DailyRollup" (id, metric, dimension, date, value, "updatedAt") VALUES (${randomUUID()}, ${metric}, '', ${d}, ${value}, now())
      ON CONFLICT (metric, dimension, date) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()`;
  };
  if (total > 0) await set("no_show_rate", Math.round((noShow / total) * 10_000) / 10_000);
  const p50 = waits[0]?.p50;
  if (p50 !== null && p50 !== undefined) await set("wait_seconds_p50", Math.round(Number(p50)));
}

export async function analyticsReport(db: PrismaClient, q: { from: string; to: string; metric?: string }) {
  const rows = await db.dailyRollup.findMany({
    where: { date: { gte: new Date(`${q.from}T00:00:00Z`), lte: new Date(`${q.to}T00:00:00Z`) }, ...(q.metric ? { metric: q.metric } : {}) },
    orderBy: [{ date: "asc" }, { metric: "asc" }, { dimension: "asc" }],
    take: 5000,
  });
  return { items: rows.map((r) => ({ metric: r.metric, dimension: r.dimension, date: r.date.toISOString().slice(0, 10), value: r.value, valuePaise: r.valuePaise === null ? null : Number(r.valuePaise) })) };
}
void Prisma;
