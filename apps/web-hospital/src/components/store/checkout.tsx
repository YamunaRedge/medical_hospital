"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { FileCheck2 } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";
import { SignedInBar, SignIn, useMe } from "@/components/client/signin";
import { EMAIL, Field, inputCls, Notice, Submit, validName } from "@/components/client/ui";
import { track } from "@/lib/analytics";
import { ApiError, patientApi, unwrap, PH } from "@/lib/client-api";
import { clock, rupees } from "@/lib/format";
import { acceptable, uploadFile } from "@/lib/upload";
import { useCart, type Kind } from "./cart";

interface FamilyMember {
  relation: string;
  patient: { id: string; name: string };
}

const IST = 5.5 * 3600_000;
const istDate = (d = new Date()) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const istMinute = (iso: string) => {
  const d = new Date(Date.parse(iso) + IST);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
interface LabDay {
  slots: { start: string; free: number }[];
  firstDate: string;
  lastDate: string;
}

/**
 * Checkout for both stores. Signs in (the cart carries over), then asks only what the order needs:
 * who it is for, the lab time (tests), the prescription (medicines that need one), and how to pay.
 * Every error is shown next to its field, in the reader's language, saying how to fix it.
 */
export function Checkout({ kind, onlinePharmacy, ordersBase }: { kind: Kind; onlinePharmacy: boolean; ordersBase: string }) {
  const t = useTranslations("store");
  const locale = useLocale();
  const router = useRouter();
  const { me, refresh, signOut } = useMe();
  const { cart, reload } = useCart(kind);
  const [family, setFamily] = useState<FamilyMember[]>([]);
  const [patientId, setPatientId] = useState("");
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState<string | null>(null);
  const [labDay, setLabDay] = useState<LabDay | null>(null);
  const [rxFile, setRxFile] = useState<File | null>(null);
  const onlineAllowed = kind === "lab" || onlinePharmacy;
  const [payMode, setPayMode] = useState<"online" | "counter">(onlineAllowed ? "online" : "counter");
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  // Book Test contact: full name (required), the OTP-verified mobile (shown, not editable), email (optional).
  const [contactName, setContactName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [contactEmail, setContactEmail] = useState("");
  const [contactMobile, setContactMobile] = useState("");

  // The account's own record gives the verified mobile.
  useEffect(() => {
    if (kind !== "lab" || !me?.patientId) return;
    unwrap<{ mobile: string }>(patientApi.GET("/v1/patients/{id}", { params: { header: PH, path: { id: me.patientId } } }))
      .then((p) => setContactMobile(p.mobile))
      .catch(() => setContactMobile(""));
  }, [kind, me?.patientId]);

  // Until the person types a name, it follows whoever the tests are for.
  useEffect(() => {
    if (kind !== "lab" || nameEdited || !me) return;
    const f = family.find((x) => x.patient.id === patientId);
    setContactName(f ? f.patient.name : patientId === me.patientId ? me.displayName : "");
  }, [kind, nameEdited, patientId, family, me]);

  // After sign-in the API merges this browser's cart into the account's: fetch it again.
  useEffect(() => {
    if (!me?.patientId) return;
    void reload();
    setPatientId((p) => p || me.patientId!);
    unwrap<{ items: FamilyMember[] }>(patientApi.GET("/v1/patients/{id}/family", { params: { header: PH, path: { id: me.patientId } } }))
      .then((r) => setFamily(r.items))
      .catch(() => setFamily([]));
  }, [me?.patientId, reload]);

  // The lab's collection times and places left come from the API (rules in the admin settings).
  const today = istDate();
  const [range, setRange] = useState<{ first: string; last: string }>({ first: today, last: addDays(today, 6) });
  const [reloadSlots, setReloadSlots] = useState(0);
  useEffect(() => {
    if (kind !== "lab") return;
    const date = day || today;
    let live = true;
    setLabDay(null);
    unwrap<LabDay>(patientApi.GET("/v1/stores/lab/slots", { params: { query: { date } } }))
      .then((r) => {
        if (!live) return;
        setLabDay(r);
        setRange({ first: r.firstDate, last: r.lastDate });
      })
      .catch(() => live && setLabDay({ slots: [], firstDate: today, lastDate: today }));
    return () => {
      live = false;
    };
  }, [kind, day, today, reloadSlots]);
  const days = useMemo(() => {
    const out: string[] = [];
    for (let d = range.first; d <= range.last && out.length < 14; d = addDays(d, 1)) out.push(d);
    return out;
  }, [range]);
  const wd = (useTranslations("common").raw("weekdays") as string[]) ?? [];

  if (me === undefined || !cart) return <div className="d-skeleton h-48 rounded-panel bg-soft" aria-busy="true" />;
  if (!me || !me.patientId) return <SignIn needPatient onSignedIn={() => void refresh()} />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (kind === "lab") {
      if (!contactName.trim()) e2.name = t("errContactNameEmpty");
      else if (!validName(contactName)) e2.name = t("errContactName");
      if (contactEmail.trim() && !EMAIL.test(contactEmail.trim())) e2.email = t("errContactEmail");
    }
    if (!cart.items.length) e2.cart = t("errEmpty");
    if (!patientId) e2.patient = t("errPatient");
    if (kind === "lab" && (!day || !slot)) e2.slot = t("errSlot");
    if (kind === "pharmacy" && cart.rxRequired && !acceptable("prescription", rxFile)) e2.rx = t("errRx");
    if (kind === "lab" && rxFile && !acceptable("prescription", rxFile)) e2.rx = t("errRx");
    setErr(e2);
    if (Object.keys(e2).length) {
      // Take the reader to the first field that needs fixing.
      const first = (["name", "email", "patient", "slot", "rx"] as const).find((k) => e2[k]);
      if (first) document.getElementById({ name: "co-name", email: "co-email", patient: "co-who", slot: "co-slot", rx: "co-rx" }[first])?.focus();
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      // Medicines: the prescription when needed. Tests: the doctor's test slip, if the patient adds one.
      const rxFileId = rxFile && (kind === "lab" || cart.rxRequired) ? await uploadFile("prescription", rxFile) : null;
      const r = await unwrap<{ id: string; orderNo: string }>(
        patientApi.POST("/v1/stores/{kind}/checkout", { params: { header: PH, path: { kind } }, body: { payMode, patientId, slotStart: kind === "lab" ? slot : null, rxFileId, ...(kind === "lab" ? { contactName: contactName.trim(), contactEmail: contactEmail.trim() || null } : {}) } }),
      );
      track(kind === "lab" ? "test_order" : "pharmacy_order", { step: "checkout", payMode });
      await reload();
      router.push(`${ordersBase}/${r.id}?placed=1`);
    } catch (x) {
      if (x instanceof ApiError && x.code === "conflict" && /lab time/i.test(x.message)) {
        setErr({ slot: t("slotFull") });
        setSlot(null);
        setReloadSlots((n) => n + 1); // show the day's places again
      } else if (x instanceof ApiError && x.code === "validation_failed" && /contactName/i.test(x.message)) setErr({ name: t("errContactName") });
      else if (x instanceof ApiError && x.code === "validation_failed" && /contactEmail/i.test(x.message)) setErr({ email: t("errContactEmail") });
      else if (x instanceof ApiError && x.code === "validation_failed" && /lab time|slotStart/i.test(x.message)) setErr({ slot: t("errSlot") });
      else if (x instanceof ApiError && x.code === "conflict" && /available/i.test(x.message)) setNotice(t("errUnavailable"));
      else if (x instanceof ApiError && x.code === "conflict" && /empty/i.test(x.message)) setNotice(t("errEmpty"));
      else if (x instanceof ApiError && (x.code === "unsupported_media_type" || x.code === "payload_too_large")) setErr({ rx: t("errRx") });
      else setNotice(x instanceof ApiError ? x.message : (x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const people = [{ id: me.patientId, label: t("self", { name: me.displayName }) }, ...family.map((f) => ({ id: f.patient.id, label: `${f.patient.name} (${f.relation})` }))];
  return (
    <div className="space-y-6">
      <SignedInBar me={me} onSignOut={() => void signOut()} />
      <form className="grid gap-6" noValidate onSubmit={submit} data-testid="checkout">
        {kind === "lab" ? (
          <div className="grid gap-4 sm:max-w-xl" data-testid="contact-fields">
            <Field id="co-name" label={t("contactName")} hint={t("contactNameHint")} error={err.name}>
              <input id="co-name" className={inputCls} autoComplete="name" maxLength={60} value={contactName} onChange={(e) => { setNameEdited(true); setContactName(e.target.value); }} aria-invalid={!!err.name} aria-required="true" aria-describedby={err.name ? "co-name-err" : undefined} data-testid="contact-name" />
            </Field>
            <Field id="co-mobile" label={t("contactMobile")} hint={t("contactMobileHint")}>
              <input id="co-mobile" className={`${inputCls} bg-soft tracking-wider`} inputMode="numeric" value={contactMobile} readOnly aria-readonly="true" data-testid="contact-mobile" />
            </Field>
            <Field id="co-email" label={t("contactEmail")} error={err.email}>
              <input id="co-email" type="email" className={inputCls} autoComplete="email" inputMode="email" maxLength={254} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} aria-invalid={!!err.email} aria-describedby={err.email ? "co-email-err" : undefined} data-testid="contact-email" />
            </Field>
          </div>
        ) : null}
        {kind === "lab" ? (
          <div>
            <p className="text-body font-medium">{t("yourTests")}</p>
            <ul className="mt-2 divide-y divide-line rounded-base border border-line" data-testid="checkout-items">
              {cart.items.map((i) => (
                <li key={i.id} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-body">
                  <span className="min-w-0 truncate">{locale === "en" ? i.name : i.nameTe || i.name}</span>
                  <span className="shrink-0 tabular-nums">{rupees(i.unitPricePaise)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-h3 font-bold text-ink">
          {t("total")}: <span className="tabular-nums text-navy">{rupees(cart.totalPaise)}</span>
        </p>
        {err.cart ? <Notice text={err.cart} tone="error" /> : null}
        <Field id="co-who" label={t("who")} error={err.patient}>
          <select id="co-who" className={inputCls} value={patientId} onChange={(e) => setPatientId(e.target.value)} aria-invalid={!!err.patient}>
            <option value="">-</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>

        {kind === "lab" ? (
          <fieldset id="co-slot" tabIndex={-1} className="outline-none" aria-describedby={err.slot ? "co-slot-err" : undefined}>
            <legend className="text-body font-medium">{t("slot")}</legend>
            <p className="mt-2 text-small font-semibold text-muted-foreground">{t("pickDay")}</p>
            <div className="mt-1 grid grid-cols-4 gap-2 sm:grid-cols-7">
              {days.map((d) => (
                <button key={d} type="button" aria-pressed={day === d} onClick={() => { setDay(d); setSlot(null); }} className={cn("flex h-16 flex-col items-center justify-center rounded-base border text-small", day === d ? "border-navy bg-navy text-white" : "border-line bg-white text-ink hover:border-navy")} data-testid="slot-day">
                  <span>{wd[new Date(`${d}T00:00:00Z`).getUTCDay()]}</span>
                  <span className="text-body font-semibold">{Number(d.slice(8))}</span>
                </button>
              ))}
            </div>
            {day ? (
              <>
                <p className="mt-4 text-small font-semibold text-muted-foreground">{t("pickTime")}</p>
                {labDay === null ? (
                  <div className="mt-1 grid grid-cols-3 gap-2 sm:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <div key={i} className="d-skeleton h-14 rounded-base bg-soft" />)}</div>
                ) : labDay.slots.length === 0 ? (
                  <p className="mt-1 rounded-base bg-soft p-4 text-body">{t("noSlots")}</p>
                ) : (
                  <div className="mt-1 grid max-h-64 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5" role="radiogroup" aria-label={t("pickTime")}>
                    {labDay.slots.map((s) => (
                      <button key={s.start} type="button" role="radio" aria-checked={slot === s.start} disabled={s.free === 0} onClick={() => setSlot(s.start)} className={cn("flex h-14 flex-col items-center justify-center rounded-base border text-small font-medium disabled:cursor-not-allowed disabled:opacity-50", slot === s.start ? "border-navy bg-navy text-white" : "border-line bg-white hover:border-navy")} data-testid="slot-time">
                        <span>{clock(istMinute(s.start), locale)}</span>
                        <span className="text-[0.8125rem] font-normal">{s.free === 0 ? t("slotTaken") : t("placesLeft", { count: s.free })}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : null}
            {err.slot ? (
              <p id="co-slot-err" className="mt-2 text-small font-medium text-red" role="alert">
                {err.slot}
              </p>
            ) : null}
          </fieldset>
        ) : null}

        {kind === "lab" || cart.rxRequired ? (
          <Field id="co-rx" label={kind === "lab" ? t("slipFile") : t("rxFile")} hint={kind === "lab" ? t("slipHint") : t("rxNeeded")} error={err.rx}>
            <input id="co-rx" type="file" accept="image/jpeg,image/png,application/pdf" className={`${inputCls} h-auto py-2 file:mr-3 file:h-9 file:rounded-base file:border-0 file:bg-soft file:px-3 file:text-navy`} onChange={(e) => setRxFile(e.target.files?.[0] ?? null)} aria-invalid={!!err.rx} data-testid="rx-input" />
            {rxFile && acceptable("prescription", rxFile) ? (
              <p className="flex items-center gap-2 text-small font-medium text-whatsapp">
                <FileCheck2 className="size-4" aria-hidden />
                {t("rxUploaded")}: {rxFile.name}
              </p>
            ) : null}
          </Field>
        ) : null}

        <fieldset>
          <legend className="text-body font-medium">{t("payMode")}</legend>
          {!onlineAllowed ? <p className="mt-2 rounded-base bg-soft px-4 py-3 text-body">{t("reserveMode")}</p> : null}
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(onlineAllowed ? (["online", "counter"] as const) : (["counter"] as const)).map((m) => (
              <label key={m} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-base border px-4 text-body", payMode === m ? "border-navy bg-soft" : "border-line bg-white")}>
                <input type="radio" name="paymode" value={m} checked={payMode === m} onChange={() => setPayMode(m)} className="size-5 accent-[var(--color-navy)]" data-testid={`pay-${m}`} />
                {m === "online" ? t("online") : kind === "lab" ? t("counterLab") : t("counterPharmacy")}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <Submit busy={busy} testId="place-order">
            {kind === "pharmacy" && !onlinePharmacy ? t("reserve") : t("placeOrder")}
          </Submit>
        </div>
        <Notice text={notice} tone="error" />
      </form>
    </div>
  );
}
