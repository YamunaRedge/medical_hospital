"use client";

/**
 * A section that is in the sidebar but not built yet: its hero, what staff will do there, and a
 * plain note that it comes next. Nothing on this page pretends to work.
 */
import { Construction } from "lucide-react";
import { GlassPanel, HeroPanel, SolidPanel } from "../components/glass";
import { ALL_ITEMS } from "../nav";

export function SectionPage({ itemKey }: { itemKey: string }) {
  const item = ALL_ITEMS.find((i) => i.key === itemKey)!;
  const words = item.label.split(/\s+/);
  const accent = words[words.length - 1]!.replace(/[^\w-]/g, "");
  return (
    <>
      <HeroPanel eyebrow={item.label} title={item.label} accent={accent && accent.length > 2 ? accent : undefined} lead={item.summary} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <SolidPanel labelledBy={`h-${item.key}-plans`}>
          <h2 id={`h-${item.key}-plans`} className="text-lg font-bold text-ink">
            What you will do here
          </h2>
          <ul className="mt-4 grid gap-3">
            {(item.plans ?? []).map((p) => (
              <li key={p} className="flex items-start gap-3 text-[15px] text-ink">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-red" />
                {p}
              </li>
            ))}
          </ul>
        </SolidPanel>
        <GlassPanel labelledBy={`h-${item.key}-status`} className="flex flex-col justify-center">
          <Construction className="size-7 text-navy" aria-hidden />
          <h2 id={`h-${item.key}-status`} className="mt-3 text-lg font-bold text-ink">
            Coming next
          </h2>
          <p className="mt-1 text-[15px] text-muted" data-testid="section-status">
            This screen is part of the next admin step. Until then, the website keeps working as it does today.
          </p>
        </GlassPanel>
      </div>
    </>
  );
}
