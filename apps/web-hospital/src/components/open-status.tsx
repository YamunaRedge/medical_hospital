"use client";

import { useEffect, useState } from "react";
import { clock } from "@/lib/format";

/** Minutes since midnight in India (Asia/Kolkata), ticking every 30 s; null until the page is live. */
export function useIstMinute(): number | null {
  const [m, setM] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setM((d.getUTCHours() * 60 + d.getUTCMinutes() + 330) % 1440);
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return m;
}

export type Slot = { start: number; end: number };
export type OpenLabels = { now: string; opensAt: string; done: string; notToday: string };
type State = "now" | "later" | "done" | "none";

export function openState(slots: Slot[], minute: number): { state: State; next?: number } {
  if (!slots.length) return { state: "none" };
  if (slots.some((s) => minute >= s.start && minute < s.end)) return { state: "now" };
  const later = slots.filter((s) => s.start > minute).map((s) => s.start);
  if (later.length) return { state: "later", next: Math.min(...later) };
  return { state: "done" };
}

const tone: Record<State, string> = {
  now: "bg-[#dcfce7] text-[#166534]",
  later: "bg-[#fef3c7] text-[#92400e]",
  done: "bg-soft text-muted-foreground",
  none: "bg-soft text-muted-foreground",
};

/**
 * "Open now" / "Opens at 2:00 pm" / "Done for today" / "Not today", worked out in the visitor's browser
 * from today's OPD times, so a cached page never shows a stale status. Before the clock is known it
 * shows the server's plain "today / not today" text (`fallback`) at the same size.
 */
export function OpenBadge({ slots, labels, locale, fallback, className = "" }: { slots: Slot[]; labels: OpenLabels; locale: string; fallback: string; className?: string }) {
  const minute = useIstMinute();
  if (minute === null) return <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-[0.8125rem] font-medium ${slots.length ? tone.now : tone.none} ${className}`}>{fallback}</span>;
  const { state, next } = openState(slots, minute);
  const text = state === "now" ? labels.now : state === "later" ? labels.opensAt.replace("{time}", clock(next!, locale)) : state === "done" ? labels.done : labels.notToday;
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[0.8125rem] font-medium ${tone[state]} ${className}`} data-open={state} data-dynamic>
      {state === "now" ? <span className="live-dot relative inline-block size-1.5 rounded-full bg-[#16a34a]" aria-hidden /> : null}
      {text}
    </span>
  );
}
