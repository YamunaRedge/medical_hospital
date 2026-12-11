"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2, LocateFixed } from "lucide-react";
import { Input } from "@nmh/ui/components/input";
import { Label } from "@nmh/ui/components/label";
import { Textarea } from "@nmh/ui/components/textarea";
import { cn } from "@nmh/ui/lib/utils";
import { ApiError, publicApi, unwrap } from "@/lib/client-api";

const MOBILE = /^[6-9]\d{9}$/;
const ORDER = ["requested", "dispatched", "arrived", "completed"] as const;

/** Public ambulance request with an optional GPS pin, then status tracking (ref code + mobile). */
export function AmbulanceForm() {
  const t = useTranslations("ambulance");
  const tb = useTranslations("booking");
  const tc = useTranslations("common");
  const [f, setF] = useState({ callerName: "", callerMobile: "", locationText: "", landmark: "", condition: "" });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [pinMsg, setPinMsg] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ refCode: string } | null>(null);
  const [track, setTrack] = useState({ refCode: "", mobile: "" });
  const [status, setStatus] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const locate = () => {
    if (!navigator.geolocation) return setPinMsg(t("locationFailed"));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPin({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) });
        setPinMsg(t("locationAdded"));
      },
      () => setPinMsg(t("locationFailed")),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.callerName.trim().length < 2) er.callerName = t("errName");
    if (!MOBILE.test(f.callerMobile)) er.callerMobile = tb("errMobile");
    if (f.locationText.trim().length < 3) er.locationText = t("errLocation");
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await unwrap<{ refCode: string }>(
        publicApi.POST("/v1/ambulance/requests", {
          body: { callerName: f.callerName.trim(), callerMobile: f.callerMobile, locationText: f.locationText.trim(), landmark: f.landmark.trim() || null, condition: f.condition.trim() || null, lat: pin?.lat ?? null, lng: pin?.lng ?? null } as never,
        }),
      );
      setSent(r);
      setTrack({ refCode: r.refCode, mobile: f.callerMobile });
      setStatus("requested");
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : tc("error"));
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    setBusy(true);
    setNotice("");
    try {
      const r = await unwrap<{ status: string }>(publicApi.POST("/v1/ambulance/requests/status", { body: { refCode: track.refCode.trim().toUpperCase(), mobile: track.mobile } as never }));
      setStatus(r.status);
    } catch {
      setNotice(tc("error"));
    } finally {
      setBusy(false);
    }
  };

  const labels = t.raw("status") as Record<string, string>;
  const err = (k: string) => (errors[k] ? <p className="text-small font-medium text-red" role="alert">{errors[k]}</p> : null);
  return (
    <div className="space-y-8">
      {!sent ? (
        <form onSubmit={submit} noValidate className="grid gap-4" data-testid="ambulance-form">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="am-name">{t("name")}</Label>
              <Input id="am-name" autoComplete="name" value={f.callerName} onChange={(e) => set("callerName", e.target.value)} className="h-12 text-body" aria-invalid={!!errors.callerName} />
              {err("callerName")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="am-mobile">{t("mobile")}</Label>
              <Input id="am-mobile" inputMode="numeric" maxLength={10} autoComplete="tel-national" value={f.callerMobile} onChange={(e) => set("callerMobile", e.target.value.replace(/\D/g, ""))} className="h-12 text-body" aria-invalid={!!errors.callerMobile} />
              {err("callerMobile")}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="am-loc">{t("location")}</Label>
            <Input id="am-loc" value={f.locationText} onChange={(e) => set("locationText", e.target.value)} className="h-12 text-body" aria-invalid={!!errors.locationText} />
            {err("locationText")}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={locate} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base border border-navy px-5 text-body font-semibold text-navy hover:bg-soft">
              <LocateFixed className="size-5" aria-hidden />
              {t("useLocation")}
            </button>
            {pinMsg ? (
              <p className={cn("text-small font-medium", pin ? "text-whatsapp" : "text-muted-foreground")} role="status">
                {pinMsg}
                {pin ? ` (${pin.lat}, ${pin.lng})` : ""}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="am-land">{t("landmark")}</Label>
            <Input id="am-land" value={f.landmark} onChange={(e) => set("landmark", e.target.value)} className="h-12 text-body" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="am-cond">{t("condition")}</Label>
            <Textarea id="am-cond" rows={2} value={f.condition} onChange={(e) => set("condition", e.target.value)} className="text-body" />
          </div>
          <button type="submit" disabled={busy} className="inline-flex h-14 items-center justify-center gap-2 rounded-base bg-red px-6 text-h3 font-bold text-white hover:brightness-110 disabled:opacity-60">
            {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null}
            {t("submit")}
          </button>
        </form>
      ) : (
        <div className="rounded-panel bg-soft p-6" role="status" data-testid="ambulance-sent">
          <CheckCircle2 className="size-10 text-whatsapp" aria-hidden />
          <p className="mt-2 text-h3 font-bold text-navy">{t("sent")}</p>
          <p className="mt-1 text-body">{t("sentSub", { ref: sent.refCode })}</p>
        </div>
      )}

      <section aria-labelledby="am-track" className="rounded-panel bg-white p-6 ring-1 ring-line">
        <h2 id="am-track" className="text-h3 font-bold">
          {t("trackTitle")}
        </h2>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="tr-ref">{t("ref")}</Label>
            <Input id="tr-ref" value={track.refCode} onChange={(e) => setTrack((p) => ({ ...p, refCode: e.target.value }))} className="h-12 w-44 text-body uppercase" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tr-mob">{t("mobile")}</Label>
            <Input id="tr-mob" inputMode="numeric" maxLength={10} value={track.mobile} onChange={(e) => setTrack((p) => ({ ...p, mobile: e.target.value.replace(/\D/g, "") }))} className="h-12 w-44 text-body" />
          </div>
          <button type="button" onClick={check} disabled={busy || !track.refCode || !MOBILE.test(track.mobile)} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center rounded-base bg-navy px-5 text-body font-semibold text-white disabled:opacity-50">
            {t("track")}
          </button>
        </div>
        {status ? (
          <ul className="d-timeline d-timeline-vertical mt-6 md:d-timeline-horizontal" data-testid="ambulance-status">
            {(status === "cancelled" ? ["requested", "cancelled"] : ORDER).map((s, i, arr) => {
              const reached = status === "cancelled" ? true : ORDER.indexOf(status as (typeof ORDER)[number]) >= i;
              return (
                <li key={s}>
                  {i > 0 ? <hr className={reached ? "bg-navy" : "bg-line"} /> : null}
                  <div className={cn("d-timeline-end d-timeline-box text-body", reached ? "border-navy font-semibold text-navy" : "text-muted-foreground")}>{labels[s]}</div>
                  <div className="d-timeline-middle">
                    <span className={cn("block size-4 rounded-full", reached ? "bg-navy" : "bg-line")} />
                  </div>
                  {i < arr.length - 1 ? <hr className={reached ? "bg-navy" : "bg-line"} /> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
      {notice ? (
        <p className="text-body text-red" role="alert">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
