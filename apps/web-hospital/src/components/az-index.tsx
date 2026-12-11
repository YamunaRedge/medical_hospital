"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, Search, X } from "lucide-react";

export type AzItem = { key: string; name: string; sub?: string; sortKey: string; href: string };
export type AzTab = "departments" | "diseases" | "treatments";
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const letterOf = (s: string) => (s.trim()[0] ?? "").toUpperCase();

/**
 * A to Z: tabs (Departments | Diseases | Treatments), the 26 letters (a letter with nothing under it is
 * disabled), and a search box that filters as you type. Results are a plain list grouped by letter.
 * Items are grouped by their English name, so Telugu readers see the same letters (names shown in
 * Telugu, English underneath). Letters wrap onto lines on phones; nothing scrolls sideways.
 */
export function AzIndex({ data, initial, labels }: { data: Record<AzTab, AzItem[]>; initial: { tab: AzTab; letter: string | null; q: string }; labels: { tabs: Record<AzTab, string>; tabsLabel: string; letters: string; all: string; search: string; none: string; count: string } }) {
  const [tab, setTab] = useState<AzTab>(initial.tab);
  const [letter, setLetter] = useState<string | null>(initial.letter);
  const [q, setQ] = useState(initial.q);
  const items = data[tab];
  const has = useMemo(() => new Set(items.map((x) => letterOf(x.sortKey))), [items]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return items.filter((x) => (!letter || letterOf(x.sortKey) === letter) && (!k || x.name.toLowerCase().includes(k) || (x.sub ?? "").toLowerCase().includes(k) || x.sortKey.toLowerCase().includes(k)));
  }, [items, letter, q]);
  const groups = useMemo(() => {
    const m = new Map<string, AzItem[]>();
    for (const x of [...shown].sort((a, b) => a.sortKey.localeCompare(b.sortKey))) m.set(letterOf(x.sortKey), [...(m.get(letterOf(x.sortKey)) ?? []), x]);
    return [...m];
  }, [shown]);
  const pickTab = (t: AzTab) => {
    setTab(t);
    if (letter && !new Set(data[t].map((x) => letterOf(x.sortKey))).has(letter)) setLetter(null);
  };

  return (
    <div data-testid="az">
      <div role="tablist" aria-label={labels.tabsLabel} className="flex flex-wrap gap-x-6 border-b border-line">
        {(Object.keys(labels.tabs) as AzTab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={t === tab} onClick={() => pickTab(t)} data-tab={t} className={`-mb-px inline-flex h-12 items-center border-b-[3px] text-body font-semibold transition-colors ${t === tab ? "border-navy text-navy" : "border-transparent text-muted-foreground hover:text-navy"}`}>
            {labels.tabs[t]}
            <span className="ml-2 rounded-full bg-soft px-2 text-small text-navy">{data[t].length}</span>
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div role="group" aria-label={labels.letters} className="flex flex-wrap gap-2" data-testid="az-letters">
          <button type="button" onClick={() => setLetter(null)} aria-pressed={letter === null} className={`inline-flex h-11 items-center justify-center rounded-full border px-4 text-small font-semibold transition-colors ${letter === null ? "border-navy bg-navy text-white" : "border-navy/40 text-navy hover:bg-soft"}`}>
            {labels.all}
          </button>
          {LETTERS.map((l) => (
            <button key={l} type="button" disabled={!has.has(l)} onClick={() => setLetter(letter === l ? null : l)} aria-pressed={letter === l} data-letter={l} className={`inline-flex size-11 items-center justify-center rounded-full border text-body font-semibold transition-colors disabled:cursor-not-allowed disabled:border-line disabled:text-line ${letter === l ? "border-navy bg-navy text-white" : "border-navy/40 text-navy hover:bg-soft"}`}>
              {l}
            </button>
          ))}
        </div>
        <div className="relative">
          <label htmlFor="az-q" className="sr-only">
            {labels.search}
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-navy" aria-hidden />
          <input id="az-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={labels.search} className="h-12 w-full rounded-full border border-navy/30 bg-white pl-12 pr-10 text-body text-ink placeholder:text-muted-foreground focus:border-navy focus:outline-none focus:ring-4 focus:ring-navy/10" data-testid="az-search" />
          {q ? (
            <button type="button" onClick={() => setQ("")} aria-label="Clear" className="absolute right-2 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-soft">
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      <p className="mt-6 text-small text-muted-foreground" aria-live="polite" data-testid="az-count">
        {labels.count.replace("{count}", String(shown.length))}
      </p>
      {groups.length ? (
        <div className="mt-2 space-y-8" data-testid="az-results">
          {groups.map(([l, list]) => (
            <section key={l} aria-label={l} data-group={l} className="grid gap-x-8 md:grid-cols-[4rem_minmax(0,1fr)]">
              <p className="text-[2.5rem] font-light leading-none text-navy md:pt-2" aria-hidden>
                {l}
              </p>
              <ul className="grid border-t border-line sm:grid-cols-2 sm:gap-x-8">
                {list.map((x) => (
                  <li key={x.key} className="border-b border-line">
                    <Link prefetch={false} href={x.href} className="group flex min-h-14 items-center justify-between gap-3 py-2" data-item>
                      <span className="min-w-0">
                        <span className="block text-body font-semibold text-ink group-hover:text-navy group-hover:underline">{x.name}</span>
                        {x.sub ? <span className="block truncate text-small text-muted-foreground">{x.sub}</span> : null}
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-navy transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-body text-muted-foreground" data-testid="az-none">
          {labels.none}
        </p>
      )}
    </div>
  );
}
