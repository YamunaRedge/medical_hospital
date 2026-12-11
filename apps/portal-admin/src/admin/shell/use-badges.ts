"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { BadgeKey } from "../nav";
import { getJson } from "../api";

export type Counts = Partial<Record<BadgeKey, number>>;

/** Sidebar counts (items needing action), refreshed every minute and when the tab comes back. */
export function useBadges(enabled: boolean): Counts {
  const [counts, setCounts] = useState<Counts>({});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () => getJson<Counts>("/v1/admin/badges").then((c) => alive && setCounts(c)).catch(() => undefined);
    void load();
    const t = setInterval(load, 60_000);
    const vis = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [enabled]);
  return counts;
}

/** The shell loads the counts once; pages read them from here. */
export const BadgesContext = createContext<Counts | null>(null);
export const useBadgeCounts = () => useContext(BadgesContext);
