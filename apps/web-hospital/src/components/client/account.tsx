"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Download, MessageCircle } from "lucide-react";
import { Button } from "@nmh/ui/components/button";
import { cn } from "@nmh/ui/lib/utils";
import { ApiError, patientApi, unwrap, PH } from "@/lib/client-api";
import { rupees } from "@/lib/format";
import { resolvePublicUrl } from "@/lib/public-url";
import { Gate } from "./gate";
import { MockPay } from "./mock-pay";

export { Gate, MockPay };
import { Done, Field, inputCls, Notice, Submit } from "./ui";

const dateFmt = (iso: string, locale: string, time = false) =>
  new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "numeric", minute: "2-digit" } : {}) }).format(new Date(iso));

// ---------------------------------------------------------------- lab reports

interface LabOrder {
  id: string;
  orderNo: string;
  status: string;
  createdAt: string;
  patientName: string;
  items: { id: string; nameEn: string; nameTe: string }[];
  reports: { id: string; version: number; releasedAt: string | null }[];
}

function ReportList() {
  const t = useTranslations("reports");
  const locale = useLocale();
  const [rows, setRows] = useState<LabOrder[] | null>(null);
  const [notice, setNotice] = useState("");
  const [opening, setOpening] = useState("");
  useEffect(() => {
    unwrap<{ items: LabOrder[] }>(patientApi.GET("/v1/my/lab-orders", { params: { header: PH } })).then((r) => setRows(r.items)).catch(() => setRows([]));
  }, []);
  const open = async (reportId: string) => {
    setOpening(reportId);
    setNotice("");
    try {
      const r = await unwrap<{ url: string }>(patientApi.GET("/v1/lab/reports/{id}/download", { params: { header: PH, path: { id: reportId } } }));
      window.location.assign(r.url);
    } catch (x) {
      setNotice((x as Error).message);
    } finally {
      setOpening("");
    }
  };
  if (rows === null) return <div className="d-skeleton h-32 rounded-panel bg-soft" />;
  if (!rows.length) return <Notice text={t("none")} />;
  const portal = resolvePublicUrl(
    process.env.NEXT_PUBLIC_PATIENT_PORTAL_URL,
    "NEXT_PUBLIC_PATIENT_PORTAL_URL",
    process.env.NODE_ENV === "production",
    "http://localhost:3101",
  );
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="report-rows">
        {rows.map((o) => {
          const rep = o.reports.find((r) => r.releasedAt);
          return (
            <li key={o.id} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_var(--width-chip)_var(--width-btn)] md:items-center" data-row data-testid="report-row">
              <div className="min-w-0">
                <p className="truncate text-body font-semibold text-ink">{o.items.map((i) => (locale === "en" ? i.nameEn : i.nameTe)).join(", ")}</p>
                <p className="text-small text-muted-foreground">
                  {t("order", { no: o.orderNo })} · {o.patientName} · {t("ordered", { date: dateFmt(o.createdAt, locale) })}
                </p>
              </div>
              <span className={cn("inline-flex h-9 w-chip items-center justify-center rounded-full px-2 text-center text-small font-semibold", o.status === "released" ? "bg-whatsapp/10 text-whatsapp" : "bg-soft text-navy")}>{t(`status.${o.status}` as never)}</span>
              {rep ? (
                <Button type="button" className="h-12 w-btn text-body" disabled={opening === rep.id} onClick={() => void open(rep.id)}>
                  <Download className="size-4" aria-hidden />
                  {opening === rep.id ? t("downloading") : t("download")}
                </Button>
              ) : (
                <span className="hidden md:block" />
              )}
            </li>
          );
        })}
      </ul>
      {portal ? (
        <a href={`https://wa.me/?text=${encodeURIComponent(t("shareText", { url: portal }))}`} target="_blank" rel="noopener" className="inline-flex h-12 items-center gap-2 rounded-base bg-whatsapp px-5 text-body font-semibold text-white">
          <MessageCircle className="size-5" aria-hidden />
          {t("share")}
        </a>
      ) : null}
      <Notice text={notice} tone="error" />
    </div>
  );
}

export function LabReports() {
  return <Gate>{() => <ReportList />}</Gate>;
}

// ---------------------------------------------------------------- pay bill (+ the mock gateway panel)

interface Bill {
  id: string;
  billNo: string;
  status: string;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  createdAt: string;
  lines: { id: string; description: string; amountPaise: number }[];
  payments: { id: string; receiptNo: number | null; status: string }[];
}

function BillList() {
  const t = useTranslations("pay");
  const locale = useLocale();
  const [rows, setRows] = useState<Bill[] | null>(null);
  const [paying, setPaying] = useState<{ billId: string; intentId: string; amountPaise: number; provider: string } | null>(null);
  const [paid, setPaid] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const load = useCallback(() => unwrap<{ items: Bill[] }>(patientApi.GET("/v1/my/bills", { params: { header: PH } })).then((r) => setRows(r.items)).catch(() => setRows([])), []);
  useEffect(() => {
    void load();
  }, [load]);
  const start = async (b: Bill) => {
    setNotice("");
    try {
      const i = await unwrap<{ id: string; amountPaise: number; provider: string }>(patientApi.POST("/v1/payments/intents", { params: { header: PH }, body: { billId: b.id } }));
      setPaying({ billId: b.id, intentId: i.id, amountPaise: i.amountPaise, provider: i.provider });
    } catch (x) {
      setNotice(x instanceof ApiError ? x.message : t("failed"));
    }
  };
  if (rows === null) return <div className="d-skeleton h-32 rounded-panel bg-soft" />;
  const due = rows.filter((b) => b.duePaise > 0 && b.status !== "cancelled");
  return (
    <div className="space-y-4">
      {paid ? <Done title={t("success")} sub={t("successSub", { no: paid })} testId="pay-done" /> : null}
      {!due.length && !paid ? <Notice text={t("none")} /> : null}
      <ul className="space-y-3" data-list="bill-rows">
        {due.map((b) => (
          <li key={b.id} className="rounded-panel bg-white p-5 ring-1 ring-line" data-testid="bill-row">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_var(--width-price)_var(--width-price)_var(--width-btn)] md:items-center" data-row>
              <div className="min-w-0">
                <p className="text-body font-semibold text-ink">{t("bill", { no: b.billNo })}</p>
                <p className="truncate text-small text-muted-foreground">
                  {dateFmt(b.createdAt, locale)} · {b.lines.map((l) => l.description).join(", ")}
                </p>
              </div>
              <p className="text-small text-muted-foreground md:text-right">
                {t("total")} <span className="block text-body font-semibold text-ink">{rupees(b.totalPaise)}</span>
              </p>
              <p className="text-small text-muted-foreground md:text-right">
                {t("due")} <span className="block text-body font-bold text-red">{rupees(b.duePaise)}</span>
              </p>
              <Button type="button" className="h-12 w-btn text-body" onClick={() => void start(b)} disabled={!!paying} data-testid="pay-start">
                {t("payNow", { amount: rupees(b.duePaise) })}
              </Button>
            </div>
            {paying?.billId === b.id ? (
              <div className="mt-4">
                <MockPay
                  intentId={paying.intentId}
                  amountPaise={paying.amountPaise}
                  provider={paying.provider}
                  onCancel={() => setPaying(null)}
                  onPaid={async () => {
                    setPaying(null);
                    const fresh = await unwrap<{ items: Bill[] }>(patientApi.GET("/v1/my/bills", { params: { header: PH } }));
                    const nb = fresh.items.find((x) => x.id === b.id);
                    setPaid(String(nb?.payments.find((p) => p.receiptNo)?.receiptNo ?? ""));
                    setRows(fresh.items);
                  }}
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <Notice text={notice} tone="error" />
    </div>
  );
}

export function PayBills() {
  return <Gate>{() => <BillList />}</Gate>;
}

// ---------------------------------------------------------------- track my booking

interface Appt {
  id: string;
  referenceCode: string;
  doctorId: string | null;
  slotStart: string;
  status: string;
}

function TrackForm({ doctors }: { doctors: { id: string; name: string }[] }) {
  const t = useTranslations("track");
  const locale = useLocale();
  const [ref, setRef] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [appt, setAppt] = useState<Appt | null>(null);
  const [notice, setNotice] = useState("");
  const find = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = ref.trim().toUpperCase();
    if (!/^[A-Z0-9]{5,12}$/.test(r)) return setErr(t("errRef"));
    setErr("");
    setBusy(true);
    setNotice("");
    try {
      setAppt(await unwrap<Appt>(patientApi.GET("/v1/appointments/ref/{ref}", { params: { header: PH, path: { ref: r } } })));
    } catch {
      setAppt(null);
      setNotice(t("notFound"));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!appt) return;
    setBusy(true);
    try {
      setAppt(await unwrap<Appt>(patientApi.POST("/v1/appointments/{id}/cancel", { params: { header: PH, path: { id: appt.id } }, body: {} })));
      setNotice(t("cancelled"));
    } catch {
      setNotice(t("cannotCancel"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <form className="grid gap-4 sm:max-w-md" noValidate onSubmit={find}>
        <Field id="tr-ref" label={t("ref")} hint={t("refHint")} error={err}>
          <input id="tr-ref" className={`${inputCls} uppercase tracking-widest`} autoCapitalize="characters" maxLength={12} value={ref} onChange={(e) => setRef(e.target.value.replace(/[^a-zA-Z0-9]/g, ""))} aria-invalid={!!err} />
        </Field>
        <Submit busy={busy}>{t("find")}</Submit>
      </form>
      {appt ? (
        <dl className="divide-y divide-line rounded-panel bg-white px-5 ring-1 ring-line" data-testid="track-result">
          {[
            [t("ref"), appt.referenceCode],
            [t("doctor"), doctors.find((d) => d.id === appt.doctorId)?.name ?? "-"],
            [t("when"), dateFmt(appt.slotStart, locale, true)],
            [t("statusLabel"), t(`status.${appt.status}` as never)],
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4 py-3">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {appt?.status === "booked" ? (
        <div className="space-y-2">
          <Button type="button" variant="outline" className="h-12 text-body" onClick={() => void cancel()} disabled={busy}>
            {t("cancel")}
          </Button>
          <p className="text-small text-muted-foreground">{t("reschedule")}</p>
        </div>
      ) : null}
      <Notice text={notice} />
    </div>
  );
}

export function TrackBooking({ doctors }: { doctors: { id: string; name: string }[] }) {
  return <Gate>{() => <TrackForm doctors={doctors} />}</Gate>;
}

// ---------------------------------------------------------------- data request (privacy)

function DataRequestInner() {
  const t = useTranslations("dataReq");
  const tf = useTranslations("forms");
  const locale = useLocale();
  const [type, setType] = useState<"export" | "correct" | "delete">("export");
  const [details, setDetails] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState<{ refCode: string; dueAt: string } | null>(null);
  if (done) return <Done title={t("sent")} sub={t("sentSub", { ref: done.refCode, date: dateFmt(done.dueAt, locale) })} testId="datarequest-done" />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (type === "correct" && details.trim().length < 3) return setErr(tf("errRequired"));
    setErr("");
    setBusy(true);
    setNotice("");
    try {
      setDone(await unwrap<{ refCode: string; dueAt: string }>(patientApi.POST("/v1/my/data-requests", { params: { header: PH }, body: { type, details: details.trim() || null } })));
    } catch (x) {
      setNotice(x instanceof ApiError ? x.message : tf("error"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="grid gap-4" noValidate onSubmit={submit} data-testid="datarequest-form">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-h3 font-bold text-ink">{t("title")}</legend>
        {(["export", "correct", "delete"] as const).map((k) => (
          <label key={k} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-base border px-4 text-body", type === k ? "border-navy bg-soft" : "border-line bg-white")}>
            <input type="radio" name="dr-type" value={k} checked={type === k} onChange={() => setType(k)} className="size-5 accent-[var(--color-navy)]" />
            {t(k)}
          </label>
        ))}
      </fieldset>
      <Field id="dr-details" label={t("details")} error={err}>
        <textarea id="dr-details" rows={3} maxLength={2000} className={`${inputCls} h-auto py-3`} value={details} onChange={(e) => setDetails(e.target.value)} aria-invalid={!!err} />
      </Field>
      <div>
        <Submit busy={busy} testId="datarequest-submit">
          {tf("send")}
        </Submit>
      </div>
      <Notice text={notice} tone="error" />
    </form>
  );
}

export function DataRequest() {
  return <Gate needPatient>{() => <DataRequestInner />}</Gate>;
}
