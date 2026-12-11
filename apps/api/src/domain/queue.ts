/**
 * Queue wait estimate (pure). The average consultation time comes from real data, in order:
 *   1. today's completed consultations (called -> completed) when there are at least `minSamples`
 *   2. the department's recent days (QueueStat rows, weighted by sample size)
 *   3. the schedule's slot length (until any real data exists)
 * Estimated wait = people ahead x average / doctors serving, rounded up to whole minutes.
 */
export interface ConsultSample {
  calledAt: Date;
  completedAt: Date;
}

export interface AverageResult {
  avgSeconds: number;
  source: "today" | "recent" | "schedule";
  samples: number;
}

/** Durations outside 30 s .. 2 h are treated as data errors (a token completed by mistake, left open overnight). */
const plausible = (s: number) => s >= 30 && s <= 7200;

export function averageConsultSeconds(input: {
  today: ConsultSample[];
  recent: { avgConsultSeconds: number; sampleSize: number }[];
  scheduleSlotMinutes: number;
  minSamples?: number;
}): AverageResult {
  const durations = input.today.map((t) => (t.completedAt.getTime() - t.calledAt.getTime()) / 1000).filter(plausible);
  if (durations.length >= (input.minSamples ?? 3)) {
    return { avgSeconds: Math.round(durations.reduce((a, b) => a + b, 0) / durations.length), source: "today", samples: durations.length };
  }
  const total = input.recent.reduce((a, r) => a + r.sampleSize, 0);
  if (total > 0) {
    return { avgSeconds: Math.round(input.recent.reduce((a, r) => a + r.avgConsultSeconds * r.sampleSize, 0) / total), source: "recent", samples: total };
  }
  return { avgSeconds: Math.max(60, input.scheduleSlotMinutes * 60), source: "schedule", samples: 0 };
}

export function estimateWaitMinutes(ahead: number, avgSeconds: number, servers = 1): number {
  if (ahead <= 0) return 0;
  return Math.ceil((ahead * avgSeconds) / Math.max(1, servers) / 60);
}
