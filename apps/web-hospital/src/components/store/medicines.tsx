"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";
import { inputCls } from "@/components/client/ui";
import { publicApi, unwrap } from "@/lib/client-api";
import { rupees } from "@/lib/format";
import { medName, type Medicine } from "@/lib/medicine";
import { AddToCart } from "./cart";

export function MedicineRow({ m, base }: { m: Medicine; base: string }) {
  const t = useTranslations("store");
  const locale = useLocale();
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_var(--width-price)] items-center gap-x-4 gap-y-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_var(--width-chip)_var(--width-price)_var(--width-btn)]" data-row data-testid="medicine-row">
      <div className="col-span-2 min-w-0 md:col-span-1">
        <Link prefetch={false} href={`${base}/medicine/${m.slug}`} className="block truncate text-body font-semibold text-ink hover:text-navy hover:underline">
          {medName(m, locale)}
        </Link>
        <p className="truncate text-small text-muted-foreground">
          {t("generic")}: {m.genericName}
          {m.packSize ? ` · ${m.packSize}` : ""}
        </p>
      </div>
      <span className={cn("text-small font-medium", m.rxRequired ? "text-red" : "text-muted-foreground")}>{m.rxRequired ? t("rxRequired") : t("noRx")}</span>
      <span className="text-right text-body font-semibold tabular-nums text-ink md:text-right">
        {rupees(m.mrpPaise)}
        <span className={cn("block text-small font-medium", m.inStock ? "text-whatsapp" : "text-muted-foreground")}>{m.inStock ? t("inStock") : t("outStock")}</span>
      </span>
      <div className="col-span-2 md:col-span-1">
        <AddToCart kind="pharmacy" item={{ medicineId: m.id }} />
      </div>
    </li>
  );
}

/** Search + "show more" over the public catalogue (600 MOCK medicines; pages of 24). */
export function MedicineBrowser({ form, base, initial }: { form?: string; base: string; initial: { items: Medicine[]; nextCursor: string | null } }) {
  const t = useTranslations("store");
  const [q, setQ] = useState("");
  const [rx, setRx] = useState<"" | "yes" | "no">("");
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  // Every filter change starts a new generation: an older, slower reply (or a "more" page for an
  // older filter) is ignored, so the list always matches what is typed.
  const gen = useRef(0);
  useEffect(() => {
    const mine = ++gen.current;
    if (!q && !rx) return setData(initial);
    if (q && q.trim().length < 2) return;
    const id = setTimeout(() => {
      setBusy(true);
      unwrap<{ items: Medicine[]; nextCursor: string | null }>(publicApi.GET("/v1/public/medicines", { params: { query: { ...(form ? { form: form as never } : {}), ...(q.trim() ? { q: q.trim() } : {}), ...(rx ? { rx } : {}), limit: 24 } } }))
        .then((r) => mine === gen.current && setData(r))
        .catch(() => undefined)
        .finally(() => mine === gen.current && setBusy(false));
    }, 250);
    return () => clearTimeout(id);
  }, [q, rx, form, initial]);
  const more = async () => {
    if (!data.nextCursor) return;
    const mine = gen.current;
    setBusy(true);
    try {
      const r = await unwrap<{ items: Medicine[]; nextCursor: string | null }>(publicApi.GET("/v1/public/medicines", { params: { query: { ...(form ? { form: form as never } : {}), ...(q.trim().length >= 2 ? { q: q.trim() } : {}), ...(rx ? { rx } : {}), cursor: data.nextCursor, limit: 24 } } }));
      if (mine === gen.current) setData((d) => ({ items: [...d.items, ...r.items], nextCursor: r.nextCursor }));
    } finally {
      if (mine === gen.current) setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <label className="block space-y-1.5">
          <span className="text-body font-medium">{t("searchMeds")}</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input type="search" className={`${inputCls} pl-10`} value={q} onChange={(e) => setQ(e.target.value)} data-testid="medicine-search" />
          </span>
        </label>
        <div className="flex gap-2" role="group" aria-label={t("rx")}>
          {(["", "no", "yes"] as const).map((v) => (
            <button key={v || "all"} type="button" aria-pressed={rx === v} onClick={() => setRx(v)} className={cn("inline-flex h-12 items-center rounded-base border px-3 text-small font-semibold", rx === v ? "border-navy bg-navy text-white" : "border-line bg-white text-navy")}>
              {v === "" ? t("all") : v === "yes" ? t("rxRequired") : t("noRx")}
            </button>
          ))}
        </div>
      </div>
      <p className="text-small text-muted-foreground" role="status" aria-busy={busy}>
        {t("showing", { count: data.items.length })}
      </p>
      <ul className="divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="medicine-rows">
        {data.items.map((m) => (
          <MedicineRow key={m.id} m={m} base={base} />
        ))}
      </ul>
      {data.nextCursor ? (
        <button type="button" onClick={() => void more()} disabled={busy} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center rounded-base border border-navy px-5 text-body font-semibold text-navy hover:bg-soft disabled:opacity-60">
          {t("loadMore")}
        </button>
      ) : null}
    </div>
  );
}
