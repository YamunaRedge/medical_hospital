"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@nmh/ui/components/button";
import { Input } from "@nmh/ui/components/input";
import { Label } from "@nmh/ui/components/label";
import { Textarea } from "@nmh/ui/components/textarea";
import { Checkbox } from "@nmh/ui/components/checkbox";
import { cn } from "@nmh/ui/lib/utils";
import { track } from "@/lib/analytics";
import { ApiError, idempotencyKey, patientApi, publicApi, unwrap } from "@/lib/client-api";
import { clock, istToday } from "@/lib/format";

type Dept = { id: string; slug: string; nameTe: string; nameEn: string };
type Doc = { id: string; slug: string; nameTe: string; nameEn: string; designationTe: string; designationEn: string };
type Slot = { start: string; status: string; departmentId: string; doctorId: string };
export interface BookingResult {
  referenceCode: string;
  slotStart: string;
  doctorName: string;
}

const MOBILE = /^[6-9]\d{9}$/;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const istMinute = (iso: string) => {
  const d = new Date(Date.parse(iso) + 5.5 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

/** Name + mobile + department is enough (10.2 #8); doctor, day and time are optional refinements. */
export function BookingFlow({ initial, onDone, variant = "dialog" }: { initial?: { departmentId?: string; doctorId?: string }; onDone?: (r: BookingResult) => void; variant?: "dialog" | "page" }) {
  const t = useTranslations("booking");
  const tc = useTranslations("common");
  const locale = useLocale();
  const name = (r: { nameTe: string; nameEn: string }) => (locale === "en" ? r.nameEn : r.nameTe);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [f, setF] = useState({ name: "", mobile: "", departmentId: initial?.departmentId ?? "", doctorId: initial?.doctorId ?? "", reason: "", consent: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [date, setDate] = useState(istToday());
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState<BookingResult | null>(null);
  const [idem] = useState(idempotencyKey);
  const [verified, setVerified] = useState(false);
  // Until the person picks a day, step 2 moves to the first day that still has a free time
  // (late in the day, today is often full: a blank "no free time" looked like a dead end).
  const autoDay = useRef(true);

  useEffect(() => {
    unwrap<{ items: Dept[] }>(publicApi.GET("/v1/public/departments")).then((r) => setDepts(r.items)).catch(() => setNotice(tc("error")));
  }, [tc]);

  const dept = useMemo(() => depts.find((d) => d.id === f.departmentId), [depts, f.departmentId]);
  useEffect(() => {
    if (!dept) return setDocs([]);
    unwrap<{ items: Doc[] }>(publicApi.GET("/v1/public/doctors", { params: { query: { department: dept.slug } } })).then((r) => setDocs(r.items)).catch(() => setDocs([]));
  }, [dept]);

  // Free times on the chosen day: one doctor, or every doctor of the department.
  useEffect(() => {
    if (step !== 2 || !f.departmentId) return;
    const who = f.doctorId ? docs.filter((d) => d.id === f.doctorId) : docs;
    if (!who.length) {
      setSlots([]); // no doctors here: say "no free time", never an endless skeleton
      return;
    }
    setSlots(null);
    setSlot(null);
    let live = true;
    Promise.all(
      who.map((d) =>
        unwrap<{ slots: { start: string; status: string; departmentId: string }[] }>(publicApi.GET("/v1/appointments/slots", { params: { query: { doctorId: d.id, date } } }))
          .then((r) => r.slots.filter((s) => s.status === "available" && s.departmentId === f.departmentId).map((s) => ({ ...s, doctorId: d.id })))
          .catch(() => [] as Slot[]),
      ),
    ).then((all) => {
      if (!live) return;
      const list = all.flat().sort((a, b) => a.start.localeCompare(b.start)).filter((s, i, arr) => f.doctorId || arr.findIndex((x) => x.start === s.start) === i);
      const last = addDays(istToday(), 6);
      if (!list.length && autoDay.current && date < last) return setDate(addDays(date, 1));
      autoDay.current = false;
      setSlots(list);
    });
    return () => {
      live = false;
    };
  }, [step, date, f.departmentId, f.doctorId, docs]);

  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  const validate1 = () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 2) e.name = t("errName");
    if (!MOBILE.test(f.mobile)) e.mobile = t("errMobile");
    if (!f.departmentId) e.departmentId = t("errDepartment");
    if (!f.consent) e.consent = t("errConsent");
    setErrors(e);
    return !Object.keys(e).length;
  };

  const sendCode = async () => {
    setBusy(true);
    setNotice("");
    try {
      const r = await unwrap<{ demoCode?: string }>(patientApi.POST("/v1/auth/otp/request", { body: { mobile: f.mobile } }));
      // DEMO build: the API gives the mock code; fill it in and say so.
      if (r.demoCode) setCode(r.demoCode);
      setNotice(r.demoCode ? t("demoCode", { code: r.demoCode }) : t("codeSent", { mobile: f.mobile }));
      setStep(3);
    } catch (e) {
      setNotice(e instanceof ApiError && e.status === 429 ? e.message : tc("error"));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!/^\d{6}$/.test(code)) return setErrors({ code: t("errCode") });
    if (!slot) return;
    setBusy(true);
    setErrors({});
    try {
      // A code is single-use: after a successful sign-in, a retry (e.g. the booking call failed) skips it.
      if (!verified) {
        await unwrap(patientApi.POST("/v1/auth/otp/verify", { body: { mobile: f.mobile, code, portal: "portal_patient" } }));
        setVerified(true);
      }
      const r = await unwrap<{ referenceCode: string; slotStart: string }>(
        patientApi.POST("/v1/appointments", {
          params: { header: { "idempotency-key": idem } as never },
          body: { doctorId: slot.doctorId, departmentId: f.departmentId, slotStart: slot.start, reason: f.reason.trim() || null, source: "web", newPatient: { name: f.name.trim() } } as never,
        }),
      );
      const doc = docs.find((d) => d.id === slot.doctorId);
      const result = { referenceCode: r.referenceCode, slotStart: r.slotStart, doctorName: doc ? name(doc) : "" };
      track("book_submit", { department: dept?.slug ?? "", variant });
      setDone(result);
      setStep(4);
      onDone?.(result);
    } catch (e) {
      if (e instanceof ApiError && e.code === "slot_unavailable") {
        setErrors({ slot: t("errSlot") });
        setStep(2);
      } else if (e instanceof ApiError && (e.code === "invalid_credentials" || e.code === "otp_expired")) setErrors({ code: t("errCode") });
      else setNotice(e instanceof ApiError ? e.message : tc("error"));
    } finally {
      setBusy(false);
    }
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(istToday(), i));
  const wd = tc.raw("weekdays") as string[];
  const field = "space-y-1.5";
  const err = (k: string) => (errors[k] ? <p className="text-small font-medium text-red" role="alert">{errors[k]}</p> : null);

  return (
    <div className="space-y-5" data-testid="booking-flow">
      <ul className="d-steps w-full text-small">
        {[t("step1"), t("step2"), t("step3")].map((s, i) => (
          <li key={s} className={cn("d-step", step >= i + 1 && "d-step-primary")}>
            {s}
          </li>
        ))}
      </ul>

      {step === 1 ? (
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (validate1()) {
              autoDay.current = true;
              setStep(2);
            }
          }}
        >
          <div className={field}>
            <Label htmlFor="bk-name">{t("name")}</Label>
            <Input id="bk-name" autoComplete="name" value={f.name} onChange={(e) => set("name", e.target.value)} className="h-12 text-body" aria-invalid={!!errors.name} />
            {err("name")}
          </div>
          <div className={field}>
            <Label htmlFor="bk-mobile">{t("mobile")}</Label>
            <Input id="bk-mobile" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={f.mobile} onChange={(e) => set("mobile", e.target.value.replace(/\D/g, ""))} className="h-12 text-body tracking-wider" aria-invalid={!!errors.mobile} />
            {err("mobile")}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className={field}>
              <Label htmlFor="bk-dept">{t("department")}</Label>
              <select id="bk-dept" value={f.departmentId} onChange={(e) => setF((p) => ({ ...p, departmentId: e.target.value, doctorId: "" }))} className="h-12 w-full rounded-base border border-line bg-white px-3 text-body" aria-invalid={!!errors.departmentId}>
                <option value="">{t("pickDepartment")}</option>
                {depts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {name(d)}
                  </option>
                ))}
              </select>
              {err("departmentId")}
            </div>
            <div className={field}>
              <Label htmlFor="bk-doc">{t("doctor")}</Label>
              <select id="bk-doc" value={f.doctorId} onChange={(e) => set("doctorId", e.target.value)} disabled={!docs.length} className="h-12 w-full rounded-base border border-line bg-white px-3 text-body disabled:opacity-60">
                <option value="">{t("anyDoctor")}</option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {name(d)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className={field}>
            <Label htmlFor="bk-reason">{t("reason")}</Label>
            <Textarea id="bk-reason" rows={2} maxLength={500} value={f.reason} onChange={(e) => set("reason", e.target.value)} className="text-body" />
          </div>
          <div className="flex items-start gap-3">
            <Checkbox id="bk-consent" checked={f.consent} onCheckedChange={(v) => set("consent", v === true)} className="mt-1 size-5" aria-invalid={!!errors.consent} />
            <Label htmlFor="bk-consent" className="text-small font-normal leading-snug">
              {t("consent")}
            </Label>
          </div>
          {err("consent")}
          <Button type="submit" className="h-12 text-body">
            {t("step2")} →
          </Button>
        </form>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-small font-semibold text-muted-foreground">{t("date")}</p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {days.map((d) => {
                const w = new Date(`${d}T00:00:00Z`).getUTCDay();
                return (
                  <button key={d} type="button" onClick={() => { autoDay.current = false; setDate(d); }} aria-pressed={date === d} className={cn("flex h-16 flex-col items-center justify-center rounded-base border text-small", date === d ? "border-navy bg-navy text-white" : "border-line bg-white text-ink hover:border-navy")}>
                    <span>{wd[w]}</span>
                    <span className="text-body font-semibold">{Number(d.slice(8))}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-small font-semibold text-muted-foreground">{t("slot")}</p>
            {slots === null ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="d-skeleton h-12 rounded-base bg-soft" />)}</div>
            ) : slots.length === 0 ? (
              <p className="rounded-base bg-soft p-4 text-body">{t("noSlots")}</p>
            ) : (
              <div className="grid max-h-60 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4" role="radiogroup" aria-label={t("slot")}>
                {slots.map((s) => (
                  <button key={`${s.doctorId}${s.start}`} type="button" role="radio" aria-checked={slot === s} onClick={() => setSlot(s)} className={cn("h-12 rounded-base border text-small font-medium", slot === s ? "border-navy bg-navy text-white" : "border-line bg-white hover:border-navy")}>
                    {clock(istMinute(s.start), locale)}
                  </button>
                ))}
              </div>
            )}
            {err("slot")}
          </div>
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="h-12 flex-1" onClick={() => setStep(1)}>
              ← {t("step1")}
            </Button>
            <Button type="button" className="h-12 flex-1" disabled={!slot || busy} onClick={sendCode}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {t("sendCode")}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-4">
          <div className={field}>
            <Label htmlFor="bk-code">{t("code")}</Label>
            <Input id="bk-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="h-14 text-center text-h3 tracking-[0.5em]" aria-invalid={!!errors.code} />
            {err("code")}
          </div>
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="h-12 flex-1" onClick={() => setStep(2)}>
              ← {t("step2")}
            </Button>
            <Button type="button" className="h-12 flex-1" disabled={busy} onClick={confirm} data-testid="booking-confirm">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {t("confirm")}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 4 && done ? (
        <div className="rounded-panel bg-soft p-6 text-center" role="status" data-testid="booking-done">
          <CheckCircle2 className="mx-auto size-12 text-whatsapp" aria-hidden />
          <p className="mt-3 text-h3 font-bold text-navy">{t("done")}</p>
          <p className="mt-2 text-body">{t("doneSub", { ref: done.referenceCode })}</p>
          <p className="mt-3 text-body font-semibold">
            {done.doctorName} · {new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(done.slotStart))}
          </p>
        </div>
      ) : null}

      {notice ? (
        <p className="text-small text-muted-foreground" role="status">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
