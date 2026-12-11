"use client";

/**
 * Overview: a greeting hero, then one glass panel per queue the user may open (count of items
 * needing action, from the API), then quick links to the user's sections.
 */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../auth";
import { GlassPanel, HeroPanel, SolidPanel } from "../components/glass";
import { ALL_ITEMS, canSee, ROLE_LABELS, visibleNav } from "../nav";
import { useBadgeCounts } from "../shell/use-badges";

const greeting = () => {
  const h = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
};

export function Overview() {
  const { me, perms } = useAuth();
  const counts = useBadgeCounts() ?? {};
  if (!me) return null;
  const part = greeting();
  const first = me.displayName.replace(/\(.*\)/, "").trim().split(/\s+/).slice(0, 2).join(" ");
  const queues = ALL_ITEMS.filter((i) => i.badge && canSee(i, perms));
  const sections = visibleNav(perms).filter((g) => g.key !== "work");

  return (
    <>
      <HeroPanel eyebrow={me.roles.map((r) => ROLE_LABELS[r] ?? r).join(" · ")} title={`Good ${part}, ${first}`} accent={part} lead="Here is what needs attention today. All figures come from the hospital system and refresh every minute." />
      {queues.length ? (
        // One glass panel for all queues (the blur budget allows about 6 blurred elements on screen);
        // the tiles inside are plain translucent white, not blurred.
        <GlassPanel labelledBy="h-queues">
          <h2 id="h-queues" className="text-lg font-bold text-ink">
            Needs action
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {queues.map((q) => {
              const n = counts[q.badge!];
              return (
                <li key={q.key}>
                  <Link prefetch={false} href={q.href} className="glass-lift flex h-full items-center gap-4 rounded-[22px] bg-white/75 p-4 ring-1 ring-white/90" data-testid={`queue-${q.key}`}>
                      <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-navy text-white">
                        <q.icon className="size-6" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-ink">{q.label}</span>
                        <span className="block text-sm text-muted">{n === undefined ? "Loading…" : n ? "need action" : "nothing waiting"}</span>
                      </span>
                      <span className={`text-3xl font-bold ${n ? "text-red" : "text-navy"}`}>{n ?? "–"}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </GlassPanel>
      ) : null}
      {sections.length ? (
        <SolidPanel labelledBy="h-sections">
          <h2 id="h-sections" className="text-lg font-bold text-ink">
            Your sections
          </h2>
          <div className="mt-4 grid gap-6 md:grid-cols-2">
            {sections.map((g) => (
              <div key={g.key}>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">{g.label}</p>
                <ul className="mt-2 divide-y divide-line">
                  {g.items.map((i) => (
                    <li key={i.key}>
                      <Link prefetch={false} href={i.href} className="flex min-h-12 items-center gap-3 py-2 text-[15px] font-medium text-ink hover:text-navy">
                        <i.icon className="size-4 text-navy" aria-hidden />
                        <span className="flex-1">{i.label}</span>
                        <ArrowRight className="size-4 text-muted" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </SolidPanel>
      ) : null}
    </>
  );
}
