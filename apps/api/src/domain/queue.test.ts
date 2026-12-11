import { describe, expect, it } from "vitest";
import { averageConsultSeconds, estimateWaitMinutes } from "./queue.ts";

const t0 = new Date("2026-12-07T04:00:00Z");
const sample = (startMin: number, seconds: number) => ({ calledAt: new Date(t0.getTime() + startMin * 60_000), completedAt: new Date(t0.getTime() + startMin * 60_000 + seconds * 1000) });

describe("wait estimate", () => {
  it("uses today's real consultations when there are enough", () => {
    const r = averageConsultSeconds({ today: [sample(0, 240), sample(5, 360), sample(12, 300)], recent: [{ avgConsultSeconds: 900, sampleSize: 50 }], scheduleSlotMinutes: 10 });
    expect(r).toEqual({ avgSeconds: 300, source: "today", samples: 3 });
  });

  it("ignores implausible durations (forgotten tokens, instant clicks)", () => {
    const r = averageConsultSeconds({ today: [sample(0, 240), sample(5, 360), sample(12, 300), sample(20, 5), sample(30, 6 * 3600)], recent: [], scheduleSlotMinutes: 10 });
    expect(r).toMatchObject({ avgSeconds: 300, samples: 3 });
  });

  it("falls back to recent days (weighted), then to the schedule's slot length", () => {
    expect(averageConsultSeconds({ today: [sample(0, 240)], recent: [{ avgConsultSeconds: 600, sampleSize: 10 }, { avgConsultSeconds: 300, sampleSize: 30 }], scheduleSlotMinutes: 10 })).toEqual({ avgSeconds: 375, source: "recent", samples: 40 });
    expect(averageConsultSeconds({ today: [], recent: [], scheduleSlotMinutes: 12 })).toEqual({ avgSeconds: 720, source: "schedule", samples: 0 });
  });

  it("wait = ahead x average / doctors, rounded up to minutes", () => {
    expect(estimateWaitMinutes(0, 300)).toBe(0);
    expect(estimateWaitMinutes(4, 300)).toBe(20);
    expect(estimateWaitMinutes(5, 250)).toBe(21);
    expect(estimateWaitMinutes(4, 300, 2)).toBe(10);
  });
});
