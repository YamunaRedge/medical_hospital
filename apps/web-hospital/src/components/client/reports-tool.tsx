"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Download, Hourglass, Search } from "lucide-react";
import { patientApi, unwrap, PH } from "@/lib/client-api";
import { Gate } from "./gate";
import { inputCls, Notice } from "./ui";

interface LabOrder {
  id: string;
  orderNo: string;
  status: string;
  createdAt: string;
  patientName: string;
  patientUhid: string;
  items: { id: string; nameEn: string | null; nameTe: string | null }[];
  reports: { id: string; version: number; releasedAt: string | null }[];
}

const dateFmt = (iso: string, locale: string) => new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

/** 1 Mobile number - 2 Sign-in code - 3 Download: a plain numbered line, no boxes. */
function Steps({ at }: { at: number }) {
  const t = useTranslations("features");
  return (
    <ol className="flex flex-wrap items-center gap-x-3 gap-y-2 text-small font-semibold" data-testid="report-steps">
      {[t("reportsStep1"), t("reportsStep2"), t("reportsStep3")].map((s, i) => (
        <li key={s} className={`flex items-center gap-2 ${i + 1 <= at ? "text-navy" : "text-muted-foreground"}`}>
          {i ? <span className="h-px w-6 bg-line" aria-hidden /> : null}
          <span className={`flex size-7 items-center justify-center rounded-full ${i + 1 <= at ? "bg-navy text-white" : "bg-soft"}`}>{i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

function List({ onReady }: { onReady: () => void }) {
  const t = useTranslations("features");
  const locale = useLocale();
  const [rows, setRows] = useState<LabOrder[] | null>(null);
  const [q, setQ] = useState("");
  const [opening, setOpening] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => onReady(), [onReady]);
  useEffect(() => {
    unwrap<{ items: LabOrder[] }>(patientApi.GET("/v1/my/lab-orders", { params: { header: PH } }))
      .then((r) => setRows(r.items.filter((o) => o.status !== "cancelled")))
      .catch(() => setRows([]));
  }, []);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (rows ?? []).filter((o) => !k || o.patientUhid.toLowerCase().includes(k) || o.orderNo.toLowerCase().includes(k));
  }, [rows, q]);
  const open = async (reportId: string) => {
    setOpening(reportId);
    setErr("");
    try {
      const r = await unwrap<{ url: string }>(patientApi.GET("/v1/lab/reports/{id}/download", { params: { header: PH, path: { id: reportId } } }));
      window.location.assign(r.url);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setOpening("");
    }
  };
  if (rows === null) return <div className="d-skeleton h-32 rounded-base bg-soft" />;
  if (!rows.length) return <Notice text={t("reportsNone")} />;
  const ready = rows.filter((o) => o.reports.some((r) => r.releasedAt)).length;
  return (
    <div className="space-y-5" data-testid="report-list">
      <div className="max-w-md">
        <label htmlFor="rep-filter" className="text-small font-semibold text-ink">
          {t("reportsFilter")}
        </label>
        <div className="relative mt-1.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input id="rep-filter" className={`${inputCls} pl-10`} value={q} onChange={(e) => setQ(e.target.value)} aria-describedby="rep-filter-hint" data-testid="report-filter" />
        </div>
        <p id="rep-filter-hint" className="mt-1 text-small text-muted-foreground">
          {t("reportsFilterHint")}
        </p>
      </div>
      <p className="text-small text-muted-foreground" data-testid="report-count">
        {t("reportsCount", { ready, processing: rows.length - ready })}
      </p>
      {shown.length ? (
        <ul className="border-t border-line" data-list="report-rows">
          {shown.map((o) => {
            const rep = o.reports.find((r) => r.releasedAt);
            const names = o.items.map((i) => (locale === "en" ? i.nameEn : i.nameTe) ?? i.nameEn ?? "").filter(Boolean).join(", ");
            return (
              <li key={o.id} className="grid gap-3 border-b border-line py-4 md:grid-cols-[minmax(0,1fr)_10rem_12rem] md:items-center" data-row data-testid="report-row" data-ready={rep ? "true" : "false"}>
                <div className="min-w-0">
                  <p className="text-body font-semibold text-ink">{names}</p>
                  <p className="text-small text-muted-foreground">
                    {t("reportsOrder", { no: o.orderNo })} · UHID {o.patientUhid} · {t("reportsOrdered", { date: dateFmt(o.createdAt, locale) })}
                  </p>
                </div>
                <span className={`inline-flex h-8 w-fit items-center gap-1.5 rounded-full px-3 text-small font-semibold ${rep ? "bg-[#dcfce7] text-[#166534]" : "bg-[#fef3c7] text-[#92400e]"}`}>
                  {rep ? <CheckCircle2 className="size-4" aria-hidden /> : <Hourglass className="size-4" aria-hidden />}
                  {rep ? t("reportsReady") : t("reportsProcessing")}
                </span>
                {rep ? (
                  <button type="button" onClick={() => void open(rep.id)} disabled={opening === rep.id} className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-base bg-navy px-5 text-body font-semibold text-white transition-colors hover:bg-navy-deep disabled:opacity-60 md:w-full" data-testid="report-download">
                    <Download className="size-5" aria-hidden />
                    {opening === rep.id ? t("reportsOpening") : t("reportsDownload")}
                  </button>
                ) : (
                  <span className="hidden md:block" />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <Notice text={t("reportsNoMatch", { q })} />
      )}
      <Notice text={err} tone="error" />
    </div>
  );
}

/** /reports: mobile number, then the sign-in code, then the patient's reports (Ready ones download as PDF). */
export function ReportsTool() {
  const [at, setAt] = useState(1);
  const ready = useCallback(() => setAt(3), []);
  return (
    <div className="space-y-6">
      <Steps at={at} />
      <Gate>{() => <List onReady={ready} />}</Gate>
    </div>
  );
}
