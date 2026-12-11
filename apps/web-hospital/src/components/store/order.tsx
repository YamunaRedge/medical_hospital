"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { BellRing, CheckCircle2, Circle } from "lucide-react";
import { Button } from "@nmh/ui/components/button";
import { cn } from "@nmh/ui/lib/utils";
import { MockPay } from "@/components/client/mock-pay";
import { SignIn, useMe } from "@/components/client/signin";
import { Notice } from "@/components/client/ui";
import { ApiError, patientApi, unwrap, PH } from "@/lib/client-api";
import { rupees } from "@/lib/format";
import type { Kind } from "./cart";

interface StoreOrder {
  id: string;
  orderNo: string;
  kind: Kind;
  payMode: "online" | "counter";
  status: string;
  totalPaise: number;
  slotStart: string | null;
  contactName?: string | null;
  contactMobile?: string | null;
  contactEmail?: string | null;
  createdAt: string;
  labOrders: { id: string; orderNo: string; status: string }[];
  pharmacyOrders: { id: string; orderNo: string; status: string; pickupCode: string | null }[];
  bills: { id: string; billNo: string; status: string; totalPaise: number; paidPaise: number }[];
}

/** Statuses after which the order no longer changes (polling stops). */
const FINAL = new Set(["released", "collected", "completed", "cancelled", "expired", "rx_rejected"]);
const LAB_ORDER = ["scheduled", "sample_collected", "processing", "result_entered", "verified", "released"];
const PH_ORDER = ["rx_pending", "rx_verified", "awaiting_payment", "paid", "ready", "collected"];

/** The progress steps a patient understands, from the live order status (text + icon, never colour alone). */
function steps(o: StoreOrder, t: (k: string) => string) {
  const paid = o.bills.some((b) => b.status === "paid");
  if (o.kind === "lab") {
    const s = o.labOrders[0]?.status ?? "created";
    const at = LAB_ORDER.indexOf(s);
    return [
      { key: "placed", label: t("steps.placed"), done: true },
      ...(o.payMode === "online" ? [{ key: "paid", label: t("steps.paid"), done: paid }] : []),
      { key: "sample", label: t("steps.sample"), done: at >= 1 },
      { key: "lab", label: t("steps.lab"), done: at >= 2 },
      { key: "report", label: t("steps.report"), done: s === "released" },
    ];
  }
  const p = o.pharmacyOrders[0];
  const at = p ? PH_ORDER.indexOf(p.status) : -1;
  const needsRx = !!p && (p.status === "rx_pending" || at >= 1);
  return [
    { key: "placed", label: t("steps.placed"), done: true },
    ...(needsRx ? [{ key: "rx", label: t("steps.rx"), done: at >= 1 }] : []),
    ...(o.payMode === "online" ? [{ key: "paid", label: t("steps.paid"), done: paid }] : []),
    { key: "ready", label: t("steps.ready"), done: at >= 4 },
    { key: "collected", label: t("steps.collected"), done: p?.status === "collected" },
  ];
}

/** A calendar reminder (.ics) for the next refill: no account or server state needed. */
function refillIcs(name: string, days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  const ymd = d.toISOString().slice(0, 10).replaceAll("-", "");
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Narayana Hospital//Pharmacy//EN", "BEGIN:VEVENT", `UID:refill-${Date.now()}@narayana-nellore`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`, `DTSTART;VALUE=DATE:${ymd}`, `SUMMARY:Refill: ${name.replace(/[,;\n]/g, " ")}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(body)}`;
}

export function OrderTrack({ id, placed }: { id: string; placed: boolean }) {
  const t = useTranslations("store");
  const tl = useTranslations("reports");
  const tp = useTranslations("pay");
  const locale = useLocale();
  const { me, refresh } = useMe();
  const [o, setO] = useState<StoreOrder | null>(null);
  const [missing, setMissing] = useState(false);
  const [qr, setQr] = useState("");
  const [pay, setPay] = useState<{ intentId: string; amountPaise: number; provider: string } | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      setO(await unwrap<StoreOrder>(patientApi.GET("/v1/stores/orders/{id}", { params: { header: PH, path: { id } } })));
    } catch (x) {
      if (x instanceof ApiError && (x.status === 404 || x.status === 401)) setMissing(true);
    }
  }, [id]);

  // Live tracking: poll every 8 s while the tab is visible and the order is not finished
  // (lab and pharmacy staff move it along); a hidden tab catches up when it is shown again.
  const finished = !!o && (FINAL.has(o.status) || FINAL.has(o.labOrders[0]?.status ?? "") || FINAL.has(o.pharmacyOrders[0]?.status ?? ""));
  useEffect(() => {
    if (!me || finished) return;
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 8_000);
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [me, load, finished]);

  // The QR code library loads only on this page, after the order is known (keeps it off first load).
  const orderNo = o?.orderNo;
  useEffect(() => {
    if (!orderNo) return;
    let live = true;
    void import("qrcode").then((QRCode) => QRCode.toDataURL(orderNo, { margin: 1, width: 192, color: { dark: "#023F75", light: "#FFFFFF" } })).then((u) => live && setQr(u));
    return () => {
      live = false;
    };
  }, [orderNo]);

  if (me === undefined) return <div className="d-skeleton h-48 rounded-panel bg-soft" />;
  if (!me) return <SignIn onSignedIn={() => void refresh()} />;
  if (missing) return <Notice text={t("noOrders")} />;
  if (!o) return <div className="d-skeleton h-48 rounded-panel bg-soft" aria-busy="true" />;

  const bill = o.bills[0];
  const due = bill ? Math.max(0, bill.totalPaise - bill.paidPaise) : 0;
  const phStatus = o.pharmacyOrders[0]?.status;
  const awaiting = o.payMode === "online" && due > 0 && (o.kind === "lab" ? o.status === "awaiting_payment" : phStatus === "awaiting_payment");
  const pickup = o.pharmacyOrders[0]?.pickupCode;
  const list = steps(o, (k) => t(k as never));
  const startPay = async () => {
    setNotice("");
    try {
      const i = await unwrap<{ id: string; amountPaise: number; provider: string }>(patientApi.POST("/v1/payments/intents", { params: { header: PH }, body: { billId: bill!.id } }));
      setPay({ intentId: i.id, amountPaise: i.amountPaise, provider: i.provider });
    } catch (x) {
      setNotice(x instanceof ApiError ? x.message : (x as Error).message);
    }
  };

  return (
    <div className="space-y-6" data-testid="order-track">
      {placed ? (
        <div className="flex items-center gap-3 rounded-panel bg-whatsapp/10 px-5 py-4" role="status">
          <CheckCircle2 className="size-8 shrink-0 text-whatsapp" aria-hidden />
          <p className="text-h3 font-bold text-ink">{t("placed")}</p>
        </div>
      ) : null}
      <div className="two-col">
        <div className="space-y-4 rounded-panel bg-white p-6 text-center ring-1 ring-line">
          <p className="text-body font-semibold text-ink" data-testid="order-no">
            {t("orderNo", { no: o.orderNo })}
          </p>
          {qr ? <img src={qr} alt={t("showQr")} width={192} height={192} className="mx-auto" /> : <div className="mx-auto size-48 rounded-base bg-soft" />}
          <p className="text-small text-muted-foreground">{t("showQr")}</p>
          {pickup ? (
            <div className="rounded-base bg-soft p-4" data-testid="pickup-code">
              <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("pickupCode")}</p>
              <p className="text-display font-bold tracking-[0.2em] text-navy">{pickup}</p>
              <p className="text-small text-muted-foreground">{t("pickupHint")}</p>
            </div>
          ) : null}
        </div>
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-h3 font-bold text-ink">{t("track")}</p>
            <p className="text-small text-muted-foreground">{t("autoRefresh")}</p>
          </div>
          <ol className="space-y-0" data-testid="order-steps">
            {list.map((s) => (
              <li key={s.key} className="flex min-h-12 items-center gap-3 border-b border-line py-2" data-step={s.key} data-done={s.done}>
                {s.done ? <CheckCircle2 className="size-6 shrink-0 text-whatsapp" aria-hidden /> : <Circle className="size-6 shrink-0 text-line" aria-hidden />}
                <span className={cn("text-body", s.done ? "font-semibold text-ink" : "text-muted-foreground")}>{s.label}</span>
              </li>
            ))}
          </ol>
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-2 text-body" data-testid="order-details">
            {o.contactName ? (
              <>
                <dt className="text-muted-foreground">{t("contactName")}</dt>
                <dd className="break-words text-right font-semibold" data-testid="order-contact-name">
                  {o.contactName}
                </dd>
              </>
            ) : null}
            {o.contactMobile ? (
              <>
                <dt className="text-muted-foreground">{t("contactMobile")}</dt>
                <dd className="text-right tabular-nums">{o.contactMobile}</dd>
              </>
            ) : null}
            {o.contactEmail ? (
              <>
                <dt className="text-muted-foreground">{t("contactEmailShort")}</dt>
                <dd className="break-all text-right" data-testid="order-contact-email">
                  {o.contactEmail}
                </dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">{t("total")}</dt>
            <dd className="text-right font-semibold tabular-nums">{rupees(o.totalPaise)}</dd>
            <dt className="text-muted-foreground">{t("payMode")}</dt>
            <dd className="text-right">{o.payMode === "online" ? t("online") : o.kind === "lab" ? t("counterLab") : t("counterPharmacy")}</dd>
            {o.slotStart ? (
              <>
                <dt className="text-muted-foreground">{t("slot")}</dt>
                <dd className="text-right">{new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(o.slotStart))}</dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">{tl("title")}</dt>
            <dd className="text-right font-semibold" data-testid="order-status">
              {o.kind === "lab" ? tl(`status.${o.labOrders[0]?.status ?? "created"}` as never) : t(`pharmacyStatus.${phStatus ?? "created"}` as never)}
            </dd>
          </dl>
          {awaiting && !pay ? (
            <Button type="button" className="h-12 min-w-[var(--width-btn)] text-body" onClick={() => void startPay()} data-testid="order-pay">
              {tp("payNow", { amount: rupees(due) })}
            </Button>
          ) : null}
          {pay ? <MockPay intentId={pay.intentId} amountPaise={pay.amountPaise} provider={pay.provider} onCancel={() => setPay(null)} onPaid={() => { setPay(null); void load(); }} /> : null}
          {o.kind === "pharmacy" ? (
            <div className="rounded-base bg-soft p-4">
              <p className="flex items-center gap-2 text-body font-semibold text-ink">
                <BellRing className="size-5 text-navy" aria-hidden />
                {t("refill")}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[7, 15, 30].map((d) => (
                  <a key={d} href={refillIcs(o.orderNo, d)} download={`refill-${o.orderNo}-${d}d.ics`} className="inline-flex h-11 items-center rounded-base border border-navy bg-white px-4 text-small font-semibold text-navy hover:bg-soft">
                    {t("refillDays", { days: d })}
                  </a>
                ))}
              </div>
              <p className="mt-2 text-small text-muted-foreground">{t("refillHint")}</p>
            </div>
          ) : null}
          <Notice text={notice} tone="error" />
        </div>
      </div>
    </div>
  );
}

/** My orders (this account's family): lab orders from the test store and pharmacy orders. */
export function MyOrders({ kind, base }: { kind: Kind; base: string }) {
  const t = useTranslations("store");
  const tl = useTranslations("reports");
  const locale = useLocale();
  const { me, refresh } = useMe();
  const [rows, setRows] = useState<{ id: string; orderNo: string; status: string; createdAt: string; storeOrderId: string | null; label: string }[] | null>(null);
  useEffect(() => {
    if (!me) return;
    const path = kind === "lab" ? "/v1/my/lab-orders" : "/v1/my/pharmacy-orders";
    unwrap<{ items: { id: string; orderNo: string; status: string; createdAt: string; storeOrderId: string | null; source: string; items: { nameEn?: string; nameTe?: string; name?: string }[] }[] }>(patientApi.GET(path as "/v1/my/lab-orders", { params: { header: PH } }))
      .then((r) => setRows(r.items.filter((i) => i.source === "store" && i.storeOrderId).map((i) => ({ ...i, label: i.items.map((x) => x.name ?? (locale === "en" ? x.nameEn : x.nameTe) ?? "").join(", ") }))))
      .catch(() => setRows([]));
  }, [me, kind, locale]);
  if (me === undefined) return <div className="d-skeleton h-32 rounded-panel bg-soft" />;
  if (!me) return <SignIn onSignedIn={() => void refresh()} />;
  if (rows === null) return <div className="d-skeleton h-32 rounded-panel bg-soft" aria-busy="true" />;
  if (!rows.length) return <Notice text={t("noOrders")} />;
  return (
    <ul className="divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="order-rows">
      {rows.map((r) => (
        <li key={r.id}>
          <Link prefetch={false} href={`${base}/${r.storeOrderId}`} className="grid min-h-16 gap-1 px-5 py-3 hover:bg-soft md:grid-cols-[minmax(0,1fr)_200px_var(--width-chip)] md:items-center md:gap-4" data-row>
            <span className="min-w-0">
              <span className="block truncate text-body font-semibold text-ink">{r.label}</span>
              <span className="block text-small text-muted-foreground">
                {r.orderNo} · {new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(new Date(r.createdAt))}
              </span>
            </span>
            <span className="text-small font-medium text-navy">{kind === "lab" ? tl(`status.${r.status}` as never) : t(`pharmacyStatus.${r.status}` as never)}</span>
            <span className="text-small font-semibold text-navy md:text-right">{t("view")} →</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
