"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

/**
 * Live India time (Asia/Kolkata) in the top strip. Rendered empty on the server (time differs per
 * visitor) inside a fixed-width box, so filling it in after load shifts nothing.
 */
export function IstClock({ lang }: { lang: string }) {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat(lang === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
    const tick = () => setNow(fmt.format(new Date()));
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [lang]);
  return (
    <span className="inline-flex h-10 w-[7.5rem] items-center justify-end gap-1.5 whitespace-nowrap px-2 text-small tabular-nums text-white/85" data-testid="ist-clock">
      <Clock className="size-4 shrink-0" aria-hidden />
      <time suppressHydrationWarning>{now}</time>
      <span className="text-white/60">IST</span>
    </span>
  );
}
