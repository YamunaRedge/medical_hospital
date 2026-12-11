"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@nmh/ui/components/button";
import { patientApi, unwrap, PH } from "@/lib/client-api";
import { rupees } from "@/lib/format";
import { Notice } from "./ui";

/**
 * The demo payment step. With the Mock provider (DECISIONS #2) there is no gateway page, so the
 * patient picks UPI/card/net banking here; the API completes the intent through its SIGNED
 * webhook path, and this panel waits until the API says the intent succeeded.
 */
export function MockPay({ intentId, amountPaise, provider = "mock", onPaid, onCancel }: { intentId: string; amountPaise: number; provider?: string; onPaid: () => void; onCancel?: () => void }) {
  const t = useTranslations("pay");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // A real gateway (Razorpay) needs its checkout script, added with the live keys (M11). Until
  // then this site says so plainly instead of showing demo buttons that would fail.
  if (provider !== "mock") return <Notice text={t("gateway")} />;
  const pay = async (method: "upi" | "card" | "netbanking") => {
    setBusy(true);
    setErr("");
    try {
      await unwrap(patientApi.POST("/v1/payments/mock/{id}/complete", { params: { header: PH, path: { id: intentId } }, body: { outcome: "captured", method } }));
      for (let i = 0; i < 30; i++) {
        const s = await unwrap<{ status: string }>(patientApi.GET("/v1/payments/intents/{id}", { params: { header: PH, path: { id: intentId } } }));
        if (s.status === "succeeded") return onPaid();
        if (s.status === "failed" || s.status === "expired" || s.status === "cancelled") break;
        await new Promise((r) => setTimeout(r, 700));
      }
      setErr(t("failed"));
    } catch {
      setErr(t("failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4 rounded-panel border-2 border-dashed border-navy/40 bg-white p-5" data-testid="mock-pay">
      <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("demo")}</p>
      <p className="text-h2 font-bold text-navy">{rupees(amountPaise)}</p>
      {busy ? <p className="text-body" role="status">{t("processing")}</p> : null}
      <div className="flex flex-wrap gap-3">
        {(["upi", "card", "netbanking"] as const).map((m) => (
          <Button key={m} type="button" className="h-12 min-w-[var(--width-btn)] text-body" disabled={busy} onClick={() => void pay(m)} data-testid={`mock-pay-${m}`}>
            {t(m)}
          </Button>
        ))}
        {onCancel ? (
          <Button type="button" variant="outline" className="h-12 text-body" disabled={busy} onClick={onCancel}>
            {t("cancel")}
          </Button>
        ) : null}
      </div>
      <Notice text={err} tone="error" />
    </div>
  );
}
