"use client";

import Link from "next/link";
import { useState } from "react";
import { X } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";

export interface CmpPkg {
  id: string;
  slug: string;
  name: string;
  summary: string;
  price: string;
  mrp: string;
  tests: number;
  fasting: string;
  report: string;
  purpose: string;
}

/** Package rows with "compare up to 3" and a comparison table (BUILD_PROMPT 5.5). */
export function PackageCompare({ pkgs, locale, labels }: { pkgs: CmpPkg[]; locale: string; labels: Record<"compare" | "compareTitle" | "compareHint" | "compareClear" | "price" | "mrp" | "testsCol" | "fasting" | "report" | "purpose" | "knowMore", string> }) {
  const [sel, setSel] = useState<string[]>([]);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 3 ? s : [...s, id]));
  const chosen = pkgs.filter((p) => sel.includes(p.id));
  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-panel bg-white ring-1 ring-line">
        <ul data-list="package-rows">
          {pkgs.map((p) => {
            const on = sel.includes(p.id);
            return (
              <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_var(--width-price)] items-center gap-4 border-b border-line px-5 py-4 last:border-0 md:grid-cols-[minmax(0,1fr)_var(--width-chip)_var(--width-price)_var(--width-price)_var(--width-chip)]" data-row>
                <div className="min-w-0">
                  <Link prefetch={false} href={`/${locale}/packages/${p.slug}`} className="block truncate text-body font-semibold hover:text-navy hover:underline">
                    {p.name}
                  </Link>
                  <p className="truncate text-small text-muted-foreground">
                    {p.purpose} · {p.summary}
                  </p>
                </div>
                <p className="hidden text-small text-muted-foreground md:block">{p.report}</p>
                <p className="hidden text-right text-small text-muted-foreground line-through md:block">{p.mrp}</p>
                <p className="text-right text-h3 font-bold text-navy">{p.price}</p>
                <label className={cn("col-span-2 inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-base border text-small font-semibold md:col-span-1", on ? "border-navy bg-navy text-white" : "border-line text-navy hover:border-navy", !on && sel.length >= 3 && "cursor-not-allowed opacity-50")}>
                  <input type="checkbox" className="sr-only" checked={on} disabled={!on && sel.length >= 3} onChange={() => toggle(p.id)} />
                  {labels.compare}
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      {chosen.length ? (
        <section aria-labelledby="cmp-title" className="sticky bottom-20 z-20 rounded-panel bg-white p-5 shadow-[0_-12px_40px_-20px_rgba(1,28,54,0.45)] ring-1 ring-line md:bottom-4" data-testid="compare-panel">
          <div className="flex items-center justify-between gap-4">
            <h2 id="cmp-title" className="text-h3 font-bold">
              {labels.compareTitle}
            </h2>
            <button type="button" onClick={() => setSel([])} className="inline-flex h-11 items-center gap-1 rounded-base px-3 text-small font-semibold text-navy hover:bg-soft">
              <X className="size-4" aria-hidden />
              {labels.compareClear}
            </button>
          </div>
          {chosen.length < 2 ? <p className="mt-2 text-small text-muted-foreground">{labels.compareHint}</p> : null}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] table-fixed text-body">
              <thead>
                <tr>
                  <th scope="col" className="w-36" />
                  {chosen.map((p) => (
                    <th key={p.id} scope="col" className="px-3 py-2 text-left font-semibold">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    [labels.price, (p: CmpPkg) => p.price],
                    [labels.mrp, (p: CmpPkg) => p.mrp],
                    [labels.testsCol, (p: CmpPkg) => String(p.tests)],
                    [labels.fasting, (p: CmpPkg) => p.fasting],
                    [labels.report, (p: CmpPkg) => p.report],
                  ] as [string, (p: CmpPkg) => string][]
                ).map(([k, f]) => (
                  <tr key={k} className="border-t border-line">
                    <th scope="row" className="py-2 text-left text-small font-semibold text-muted-foreground">
                      {k}
                    </th>
                    {chosen.map((p) => (
                      <td key={p.id} className="px-3 py-2">
                        {f(p)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
