import { ChevronDown } from "lucide-react";

/** FAQ accordion with native <details> (no JavaScript, keyboard and screen-reader friendly). */
export function FaqList({ items }: { items: { id: string; q: string; a: string }[] }) {
  return (
    <div className="divide-y divide-line">
      {items.map((f) => (
        <details key={f.id} className="group py-1">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-left text-body font-semibold text-ink hover:text-navy [&::-webkit-details-marker]:hidden">
            {f.q}
            <ChevronDown className="size-5 shrink-0 text-navy transition-transform duration-200 group-open:rotate-180" aria-hidden />
          </summary>
          <p className="pb-4 text-body text-muted-foreground">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
