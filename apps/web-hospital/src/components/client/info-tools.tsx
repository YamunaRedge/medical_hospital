"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Button } from "@nmh/ui/components/button";
import { cn } from "@nmh/ui/lib/utils";
import { FaqList } from "@/components/faq-list";
import { inputCls } from "./ui";

type Answer = "yes" | "no" | "notSure";

/**
 * Arogya Sri guidance (never a decision): a card + Andhra Pradesh resident + no government
 * employee/tax payer in the family + an in-patient treatment points to "may be covered"; any
 * "not sure" sends the person to the Aarogyamitra; anything else suggests other schemes.
 */
export function EligibilityChecker() {
  const t = useTranslations("check");
  const qs = ["q1", "q2", "q3", "q4"] as const;
  const [a, setA] = useState<Partial<Record<(typeof qs)[number], Answer>>>({});
  const [result, setResult] = useState<"likely" | "maybe" | "unlikely" | null>(null);
  const complete = qs.every((q) => a[q]);
  const decide = () => {
    if (qs.some((q) => a[q] === "notSure")) return setResult("maybe");
    const yes = a.q1 === "yes" && a.q2 === "yes" && a.q3 === "no";
    if (!yes) return setResult("unlikely");
    setResult(a.q4 === "yes" ? "likely" : "maybe");
  };
  return (
    <div className="space-y-6" data-testid="eligibility">
      {qs.map((q, i) => (
        <fieldset key={q} className="border-b border-line pb-5">
          <legend className="text-body font-semibold text-ink">
            {i + 1}. {t(q)}
          </legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {(["yes", "no", "notSure"] as const).map((v) => (
              <label key={v} className={cn("inline-flex h-12 w-chip cursor-pointer items-center justify-center rounded-base border text-body font-medium", a[q] === v ? "border-navy bg-navy text-white" : "border-line bg-white text-ink hover:border-navy")}>
                <input
                  type="radio"
                  name={q}
                  value={v}
                  className="sr-only"
                  checked={a[q] === v}
                  onChange={() => {
                    setA((p) => ({ ...p, [q]: v }));
                    setResult(null);
                  }}
                />
                {t(v)}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-3">
        <Button type="button" className="h-12 min-w-[var(--width-btn)] text-body" disabled={!complete} onClick={decide} data-testid="eligibility-check">
          {t("check")}
        </Button>
        {result ? (
          <Button
            type="button"
            variant="outline"
            className="h-12 text-body"
            onClick={() => {
              setA({});
              setResult(null);
            }}
          >
            {t("again")}
          </Button>
        ) : null}
      </div>
      {result ? (
        <div className={cn("rounded-panel p-6", result === "likely" ? "bg-whatsapp/10" : result === "maybe" ? "bg-soft" : "bg-red/5")} role="status" data-testid="eligibility-result">
          <p className="text-h3 font-bold text-ink">{t(result)}</p>
          <p className="mt-2 text-body">{t(`${result}Sub`)}</p>
          <p className="mt-3 text-small text-muted-foreground">{t("guidance")}</p>
        </div>
      ) : null}
    </div>
  );
}

/** Searchable, grouped FAQs (filters in the browser; the list comes from the API). */
export function FaqSearch({ items }: { items: { id: string; q: string; a: string; group: string }[] }) {
  const t = useTranslations("faqs");
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const groups = useMemo(() => [...new Set(items.map((i) => i.group))], [items]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((i) => (!group || i.group === group) && (!needle || `${i.q} ${i.a}`.toLowerCase().includes(needle)));
  }, [items, q, group]);
  return (
    <div className="space-y-6" data-testid="faq-search">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <label className="block space-y-1.5">
          <span className="text-body font-medium">{t("search")}</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input type="search" className={`${inputCls} pl-10`} placeholder={t("placeholder")} value={q} onChange={(e) => setQ(e.target.value)} />
          </span>
        </label>
        <p className="text-small text-muted-foreground" role="status">
          {t("count", { count: shown.length })}
        </p>
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto" role="group" aria-label={t("search")}>
        {["", ...groups].map((g) => (
          <button key={g || "all"} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} className={cn("inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-small font-semibold", group === g ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy")}>
            {g ? (t.has(`groups.${g}`) ? t(`groups.${g}` as never) : g) : t("all")}
          </button>
        ))}
      </div>
      {shown.length ? (
        groups
          .filter((g) => shown.some((i) => i.group === g))
          .map((g) => (
            <section key={g} aria-labelledby={`faq-${g}`}>
              <h2 id={`faq-${g}`} className="text-h3 font-bold text-ink">
                {t.has(`groups.${g}`) ? t(`groups.${g}` as never) : g}
              </h2>
              <div className="mt-2 rounded-panel bg-white px-5 ring-1 ring-line">
                <FaqList items={shown.filter((i) => i.group === g)} />
              </div>
            </section>
          ))
      ) : (
        <p className="rounded-base bg-soft p-4 text-body">{t("none")}</p>
      )}
    </div>
  );
}
