"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Star } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";
import { ApiError, publicApi, unwrap } from "@/lib/client-api";
import { groupLabel } from "@/lib/format";
import { ConsentTick } from "./consent-tick";
import { digits, Done, Field, inputCls, MOBILE, Notice, Submit } from "./ui";

const failure = (x: unknown, tf: (k: string) => string) => (x instanceof ApiError && x.status === 429 ? tf("tooMany") : tf("error"));

/** "Please call me back": exact estimate, outstation help, contact, referring doctors. */
export function CallbackForm({ kind, services, title, sub }: { kind: "estimate" | "outstation" | "contact" | "referrer"; services?: { id: string; name: string }[]; title?: string; sub?: string }) {
  const t = useTranslations("forms");
  const locale = useLocale();
  const [f, setF] = useState({ name: "", mobile: "", town: "", serviceId: "", message: "" });
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState<{ refCode: string } | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (f.name.trim().length < 2) e2.name = t("errName");
    if (!MOBILE.test(f.mobile)) e2.mobile = t("errMobile");
    if (!consent) e2.consent = t("errConsent");
    setErr(e2);
    if (Object.keys(e2).length) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await unwrap<{ refCode: string }>(
        publicApi.POST("/v1/public/callbacks", { body: { kind, name: f.name.trim(), mobile: f.mobile, town: f.town.trim() || null, serviceId: f.serviceId || null, message: f.message.trim() || null, locale: locale === "en" ? "en" : "te", consent: true } }),
      );
      setDone(r);
    } catch (x) {
      setNotice(failure(x, t));
    } finally {
      setBusy(false);
    }
  };

  if (done) return <Done title={t("sent")} sub={t("sentSub", { ref: done.refCode, mobile: f.mobile })} testId="callback-done" />;
  return (
    <form className="grid gap-4" noValidate onSubmit={submit} data-testid={`callback-${kind}`}>
      <div>
        <p className="text-h3 font-bold text-ink">{title ?? t("callbackTitle")}</p>
        <p className="mt-1 text-body text-muted-foreground">{sub ?? t("callbackSub")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`cb-${kind}-name`} label={t("name")} error={err.name}>
          <input id={`cb-${kind}-name`} className={inputCls} autoComplete="name" value={f.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!err.name} />
        </Field>
        <Field id={`cb-${kind}-mobile`} label={t("mobile")} error={err.mobile}>
          <input id={`cb-${kind}-mobile`} className={`${inputCls} tracking-wider`} inputMode="numeric" autoComplete="tel-national" maxLength={10} value={f.mobile} onChange={(e) => set("mobile", digits(e.target.value, 10))} aria-invalid={!!err.mobile} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`cb-${kind}-town`} label={t("town")}>
          <input id={`cb-${kind}-town`} className={inputCls} maxLength={80} value={f.town} onChange={(e) => set("town", e.target.value)} />
        </Field>
        {services?.length ? (
          <Field id={`cb-${kind}-svc`} label={t("service")}>
            <select id={`cb-${kind}-svc`} className={inputCls} value={f.serviceId} onChange={(e) => set("serviceId", e.target.value)}>
              <option value="">{t("pickService")}</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>
      <Field id={`cb-${kind}-msg`} label={t("message")}>
        <textarea id={`cb-${kind}-msg`} rows={3} maxLength={2000} className={`${inputCls} h-auto py-3`} value={f.message} onChange={(e) => set("message", e.target.value)} />
      </Field>
      <ConsentTick id={`cb-${kind}-consent`} checked={consent} onChange={setConsent} error={err.consent} />
      <div>
        <Submit busy={busy}>{busy ? t("sending") : t("send")}</Submit>
      </div>
      <Notice text={notice} tone="error" />
    </form>
  );
}

/** Health camp registration (public, one per mobile). */
export function CampRegister({ slug, disabled }: { slug: string; disabled?: string }) {
  const t = useTranslations("camps");
  const tf = useTranslations("forms");
  const [f, setF] = useState({ name: "", mobile: "", age: "" });
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);
  if (disabled) return <Notice text={disabled} />;
  if (done) return <Done title={t("registered")} sub={t("registeredSub")} testId="camp-done" />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (f.name.trim().length < 2) e2.name = tf("errName");
    if (!MOBILE.test(f.mobile)) e2.mobile = tf("errMobile");
    if (f.age && (Number(f.age) > 120 || !Number.isInteger(Number(f.age)))) e2.age = tf("errAge");
    if (!consent) e2.consent = tf("errConsent");
    setErr(e2);
    if (Object.keys(e2).length) return;
    setBusy(true);
    setNotice("");
    try {
      await unwrap(publicApi.POST("/v1/public/camps/{slug}/registrations", { params: { path: { slug } }, body: { name: f.name.trim(), mobile: f.mobile, ageYears: f.age ? Number(f.age) : null, consent: true } }));
      setDone(true);
    } catch (x) {
      const reason = x instanceof ApiError && x.status === 409 ? (x.message.includes("full") ? t("fullMsg") : t("already")) : failure(x, tf);
      setNotice(reason);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="grid gap-4" noValidate onSubmit={submit} data-testid="camp-register">
      <div>
        <p className="text-h3 font-bold text-ink">{t("register")}</p>
        <p className="mt-1 text-body text-muted-foreground">{t("registerSub")}</p>
      </div>
      <Field id="camp-name" label={tf("name")} error={err.name}>
        <input id="camp-name" className={inputCls} autoComplete="name" value={f.name} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} aria-invalid={!!err.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="camp-mobile" label={tf("mobile")} error={err.mobile}>
          <input id="camp-mobile" className={`${inputCls} tracking-wider`} inputMode="numeric" maxLength={10} value={f.mobile} onChange={(e) => setF((p) => ({ ...p, mobile: digits(e.target.value, 10) }))} aria-invalid={!!err.mobile} />
        </Field>
        <Field id="camp-age" label={tf("age")} error={err.age}>
          <input id="camp-age" className={inputCls} inputMode="numeric" maxLength={3} value={f.age} onChange={(e) => setF((p) => ({ ...p, age: digits(e.target.value, 3) }))} aria-invalid={!!err.age} />
        </Field>
      </div>
      <ConsentTick id="camp-consent" checked={consent} onChange={setConsent} error={err.consent} />
      <div>
        <Submit busy={busy}>{t("register")}</Submit>
      </div>
      <Notice text={notice} tone="error" />
    </form>
  );
}

const GROUPS = ["A_POS", "A_NEG", "B_POS", "B_NEG", "AB_POS", "AB_NEG", "O_POS", "O_NEG"] as const;

export function DonorForm() {
  const t = useTranslations("blood");
  const tf = useTranslations("forms");
  const [f, setF] = useState({ name: "", mobile: "", group: "", age: "", town: "", consent: false });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);
  if (done) return <Done title={t("donorDone")} testId="donor-done" />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (f.name.trim().length < 2) e2.name = tf("errName");
    if (!MOBILE.test(f.mobile)) e2.mobile = tf("errMobile");
    if (!f.group) e2.group = t("errGroup");
    const age = Number(f.age);
    if (!(age >= 18 && age <= 65)) e2.age = t("errAge");
    if (!f.town.trim()) e2.town = tf("errRequired");
    if (!f.consent) e2.consent = t("errConsent");
    setErr(e2);
    if (Object.keys(e2).length) return;
    setBusy(true);
    try {
      await unwrap(publicApi.POST("/v1/bloodbank/donors", { body: { name: f.name.trim(), mobile: f.mobile, group: f.group as never, ageYears: age, town: f.town.trim(), consentContact: true } }));
      setDone(true);
    } catch (x) {
      setNotice(failure(x, tf));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="grid gap-4" noValidate onSubmit={submit} data-testid="donor-form">
      <div>
        <p className="text-h3 font-bold text-ink">{t("donorTitle")}</p>
        <p className="mt-1 text-body text-muted-foreground">{t("donorSub")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="dn-name" label={tf("name")} error={err.name}>
          <input id="dn-name" className={inputCls} value={f.name} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} aria-invalid={!!err.name} />
        </Field>
        <Field id="dn-mobile" label={tf("mobile")} error={err.mobile}>
          <input id="dn-mobile" className={inputCls} inputMode="numeric" maxLength={10} value={f.mobile} onChange={(e) => setF((p) => ({ ...p, mobile: digits(e.target.value, 10) }))} aria-invalid={!!err.mobile} />
        </Field>
        <Field id="dn-group" label={t("group")} error={err.group}>
          <select id="dn-group" className={inputCls} value={f.group} onChange={(e) => setF((p) => ({ ...p, group: e.target.value }))} aria-invalid={!!err.group}>
            <option value="">{t("pickGroup")}</option>
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {groupLabel(g)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="dn-age" label={t("age")} error={err.age}>
          <input id="dn-age" className={inputCls} inputMode="numeric" maxLength={2} value={f.age} onChange={(e) => setF((p) => ({ ...p, age: digits(e.target.value, 2) }))} aria-invalid={!!err.age} />
        </Field>
      </div>
      <Field id="dn-town" label={t("town")} error={err.town}>
        <input id="dn-town" className={inputCls} maxLength={80} value={f.town} onChange={(e) => setF((p) => ({ ...p, town: e.target.value }))} aria-invalid={!!err.town} />
      </Field>
      <label className="flex items-start gap-3 text-body">
        <input type="checkbox" className="mt-1 size-5 accent-[var(--color-navy)]" checked={f.consent} onChange={(e) => setF((p) => ({ ...p, consent: e.target.checked }))} aria-invalid={!!err.consent} />
        {t("consent")}
      </label>
      {err.consent ? (
        <p className="text-small font-medium text-red" role="alert">
          {err.consent}
        </p>
      ) : null}
      <div>
        <Submit busy={busy}>{tf("send")}</Submit>
      </div>
      <Notice text={notice} tone="error" />
    </form>
  );
}

export function BloodRequestForm() {
  const t = useTranslations("blood");
  const tf = useTranslations("forms");
  const [f, setF] = useState({ patientName: "", group: "", units: "1", ward: "", mobile: "", urgency: "urgent" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState<string | null>(null);
  if (done) return <Done title={t("requestDone")} sub={t("requestDoneSub", { ref: done })} testId="blood-request-done" />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (f.patientName.trim().length < 2) e2.patientName = tf("errName");
    if (!f.group) e2.group = t("errGroup");
    const units = Number(f.units);
    if (!(units >= 1 && units <= 20)) e2.units = t("errUnits");
    if (!MOBILE.test(f.mobile)) e2.mobile = tf("errMobile");
    setErr(e2);
    if (Object.keys(e2).length) return;
    setBusy(true);
    try {
      const r = await unwrap<{ refCode: string }>(publicApi.POST("/v1/bloodbank/requests", { body: { patientName: f.patientName.trim(), group: f.group as never, unitsNeeded: units, ward: f.ward.trim() || null, contactMobile: f.mobile, urgency: f.urgency as never } }));
      setDone(r.refCode);
    } catch (x) {
      setNotice(failure(x, tf));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="grid gap-4" noValidate onSubmit={submit} data-testid="blood-request">
      <p className="text-h3 font-bold text-ink">{t("requestTitle")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="br-name" label={t("patientName")} error={err.patientName}>
          <input id="br-name" className={inputCls} value={f.patientName} onChange={(e) => setF((p) => ({ ...p, patientName: e.target.value }))} aria-invalid={!!err.patientName} />
        </Field>
        <Field id="br-group" label={t("group")} error={err.group}>
          <select id="br-group" className={inputCls} value={f.group} onChange={(e) => setF((p) => ({ ...p, group: e.target.value }))} aria-invalid={!!err.group}>
            <option value="">{t("pickGroup")}</option>
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {groupLabel(g)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="br-units" label={t("unitsNeeded")} error={err.units}>
          <input id="br-units" className={inputCls} inputMode="numeric" maxLength={2} value={f.units} onChange={(e) => setF((p) => ({ ...p, units: digits(e.target.value, 2) }))} aria-invalid={!!err.units} />
        </Field>
        <Field id="br-mobile" label={tf("mobile")} error={err.mobile}>
          <input id="br-mobile" className={inputCls} inputMode="numeric" maxLength={10} value={f.mobile} onChange={(e) => setF((p) => ({ ...p, mobile: digits(e.target.value, 10) }))} aria-invalid={!!err.mobile} />
        </Field>
        <Field id="br-ward" label={t("ward")}>
          <input id="br-ward" className={inputCls} maxLength={60} value={f.ward} onChange={(e) => setF((p) => ({ ...p, ward: e.target.value }))} />
        </Field>
        <Field id="br-urgency" label={t("urgency")}>
          <select id="br-urgency" className={inputCls} value={f.urgency} onChange={(e) => setF((p) => ({ ...p, urgency: e.target.value }))}>
            {(["routine", "urgent", "emergency"] as const).map((u) => (
              <option key={u} value={u}>
                {t(`urgencies.${u}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div>
        <Submit busy={busy}>{tf("send")}</Submit>
      </div>
      <Notice text={notice} tone="error" />
    </form>
  );
}

/** QR-friendly feedback: big stars first, everything else optional. 1-2 stars open a complaint. */
export function FeedbackForm({ departments }: { departments: { id: string; name: string }[] }) {
  const t = useTranslations("feedback");
  const tf = useTranslations("forms");
  const [rating, setRating] = useState(0);
  const [f, setF] = useState({ departmentId: "", comment: "", name: "", mobile: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState<{ complaintRef: string | null } | null>(null);
  const labels = t.raw("labels") as string[];
  if (done) return <Done title={t("done")} sub={done.complaintRef ? t("doneLow", { ref: done.complaintRef }) : undefined} testId="feedback-done" />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (!rating) e2.rating = t("errRating");
    if (f.mobile && !MOBILE.test(f.mobile)) e2.mobile = tf("errMobile");
    setErr(e2);
    if (Object.keys(e2).length) return;
    setBusy(true);
    try {
      const r = await unwrap<{ complaintRef?: string | null }>(
        publicApi.POST("/v1/feedback", { body: { rating, departmentId: f.departmentId || null, comment: f.comment.trim() || null, channel: "web", contactName: f.name.trim() || null, contactMobile: f.mobile || undefined } }),
      );
      setDone({ complaintRef: r.complaintRef ?? null });
    } catch (x) {
      setNotice(failure(x, tf));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="grid gap-5" noValidate onSubmit={submit} data-testid="feedback-form">
      <fieldset>
        <legend className="text-h3 font-bold text-ink">{t("rate")}</legend>
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={t("rate")}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${t("stars", { count: n })}: ${labels[n - 1]}`} onClick={() => setRating(n)} className={cn("flex h-20 w-[4.5rem] flex-col items-center justify-center gap-1 rounded-base border text-small", rating >= n ? "border-navy bg-navy text-white" : "border-line bg-white text-ink hover:border-navy")}>
              <Star className={cn("size-7", rating >= n && "fill-current")} aria-hidden />
              {n}
            </button>
          ))}
        </div>
        {rating ? <p className="mt-2 text-body font-semibold text-navy">{labels[rating - 1]}</p> : null}
        {err.rating ? (
          <p className="mt-2 text-small font-medium text-red" role="alert">
            {err.rating}
          </p>
        ) : null}
      </fieldset>
      <Field id="fb-dept" label={t("department")}>
        <select id="fb-dept" className={inputCls} value={f.departmentId} onChange={(e) => setF((p) => ({ ...p, departmentId: e.target.value }))}>
          <option value="">{t("anyDepartment")}</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="fb-comment" label={t("comment")}>
        <textarea id="fb-comment" rows={3} maxLength={2000} className={`${inputCls} h-auto py-3`} value={f.comment} onChange={(e) => setF((p) => ({ ...p, comment: e.target.value }))} />
      </Field>
      <p className="text-body text-muted-foreground">{t("contact")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="fb-name" label={tf("name")}>
          <input id="fb-name" className={inputCls} value={f.name} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} />
        </Field>
        <Field id="fb-mobile" label={tf("mobile")} error={err.mobile}>
          <input id="fb-mobile" className={inputCls} inputMode="numeric" maxLength={10} value={f.mobile} onChange={(e) => setF((p) => ({ ...p, mobile: digits(e.target.value, 10) }))} aria-invalid={!!err.mobile} />
        </Field>
      </div>
      <div>
        <Submit busy={busy}>{t("send")}</Submit>
      </div>
      <Notice text={notice} tone="error" />
    </form>
  );
}
