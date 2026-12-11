"use client";

import { useState } from "react";
import { CheckCircle2, Clock3, Languages, PhoneCall, PhoneIncoming } from "lucide-react";
import { ApiError, publicApi, unwrap } from "@/lib/client-api";
import { ConsentTickView } from "./consent-tick-view";
import { digits, Field, inputCls, MOBILE, Notice } from "./ui";

export const TIMES = ["morning", "afternoon", "evening"] as const;
export const TOPICS = ["appointment", "test", "insurance", "opinion", "other"] as const;

/**
 * Every label the card shows, resolved on the server (see callbackText in lib/callback-text.ts), so the
 * home page ships no client i18n runtime. `sentSub` keeps its {ref} and {mobile} placeholders.
 */
export type CallbackText = {
  title: string;
  lead: string;
  points: [string, string, string];
  time: string;
  topic: string;
  times: Record<(typeof TIMES)[number], string>;
  topics: Record<(typeof TOPICS)[number], string>;
  submit: string;
  name: string;
  mobile: string;
  consent: string;
  consentLink: string;
  errName: string;
  errMobile: string;
  errConsent: string;
  sending: string;
  sent: string;
  sentSub: string;
  tooMany: string;
  error: string;
};
/** English names for the staff call list (the request message is always in English). */
const TOPIC_EN: Record<(typeof TOPICS)[number], string> = { appointment: "Appointment", test: "Test or health package", insurance: "Insurance or scheme", opinion: "Second opinion", other: "Other" };

/**
 * "Request a call back" card: a navy side with what to expect, and a short form (name, mobile, preferred
 * time, topic, consent). It uses the public callbacks API (kind "contact"); the preferred time and topic
 * go into the request's message, which the call-centre staff read. After sending, the card shows the
 * reference number.
 */
export function CallbackCard({ text: x, locale }: { text: CallbackText; locale: string }) {
  const [f, setF] = useState({ name: "", mobile: "" });
  const [time, setTime] = useState<(typeof TIMES)[number]>("morning");
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>("appointment");
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [ref, setRef] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (f.name.trim().length < 2) e2.name = x.errName;
    if (!MOBILE.test(f.mobile)) e2.mobile = x.errMobile;
    if (!consent) e2.consent = x.errConsent;
    setErr(e2);
    if (Object.keys(e2).length) return;
    setBusy(true);
    setNotice("");
    try {
      // Written in English for the staff list, whatever the site language.
      const message = `Request a call back. Topic: ${TOPIC_EN[topic]}. Preferred time: ${time}.`;
      const r = await unwrap<{ refCode: string }>(publicApi.POST("/v1/public/callbacks", { body: { kind: "contact", name: f.name.trim(), mobile: f.mobile, message, locale: locale === "en" ? "en" : "te", consent: true } }));
      setRef(r.refCode);
    } catch (e3) {
      setNotice(e3 instanceof ApiError && e3.status === 429 ? x.tooMany : x.error);
    } finally {
      setBusy(false);
    }
  };

  const chip = (on: boolean) => `inline-flex h-11 items-center justify-center rounded-full px-4 text-small font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${on ? "bg-navy text-white" : "bg-soft text-navy hover:bg-navy/10"}`;

  return (
    <div className="grid overflow-hidden rounded-[28px] bg-white shadow-[0_24px_60px_-30px_rgba(1,28,54,0.45)] ring-1 ring-line/70 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" data-testid="callback-card">
      <div className="relative isolate overflow-hidden bg-gradient-to-br from-navy to-navy-deep p-7 text-white md:p-10">
        <div className="absolute -bottom-24 -right-16 -z-10 h-72 w-72 rounded-full bg-sky/25 blur-3xl" aria-hidden />
        <span className="flex size-14 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
          <PhoneIncoming className="size-7" aria-hidden />
        </span>
        <h2 id="h-callback" className="mt-5 text-[1.75rem] font-bold leading-tight md:text-[2rem]">
          {x.title}
        </h2>
        <p className="mt-2 text-body text-white/80">{x.lead}</p>
        <ul className="mt-6 space-y-3 text-body">
          {[
            [Clock3, x.points[0]],
            [Languages, x.points[1]],
            [PhoneCall, x.points[2]],
          ].map(([Icon, text]) => {
            const I = Icon as typeof Clock3;
            return (
              <li key={String(text)} className="flex items-start gap-3">
                <I className="mt-0.5 size-5 shrink-0 text-sky" aria-hidden />
                {String(text)}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="p-6 md:p-10">
        {ref ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-8 text-center" role="status" data-testid="callback-sent">
            <CheckCircle2 className="size-14 text-[#16a34a]" aria-hidden />
            <p className="text-h2 font-bold text-ink">{x.sent}</p>
            <p className="max-w-sm text-body text-muted-foreground">{x.sentSub.replace("{ref}", ref).replace("{mobile}", f.mobile)}</p>
          </div>
        ) : (
          <form className="grid gap-5" noValidate onSubmit={submit} data-testid="callback-form">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="cbc-name" label={x.name} error={err.name}>
                <input id="cbc-name" className={inputCls} autoComplete="name" value={f.name} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} aria-invalid={!!err.name} />
              </Field>
              <Field id="cbc-mobile" label={x.mobile} error={err.mobile}>
                <input id="cbc-mobile" className={`${inputCls} tracking-wider`} inputMode="numeric" autoComplete="tel-national" maxLength={10} value={f.mobile} onChange={(e) => setF((p) => ({ ...p, mobile: digits(e.target.value, 10) }))} aria-invalid={!!err.mobile} />
              </Field>
            </div>
            <fieldset>
              <legend className="text-small font-semibold text-ink">{x.time}</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {TIMES.map((k) => (
                  <button key={k} type="button" aria-pressed={time === k} onClick={() => setTime(k)} className={chip(time === k)} data-time={k}>
                    {x.times[k]}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-small font-semibold text-ink">{x.topic}</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {TOPICS.map((k) => (
                  <button key={k} type="button" aria-pressed={topic === k} onClick={() => setTopic(k)} className={chip(topic === k)} data-topic={k}>
                    {x.topics[k]}
                  </button>
                ))}
              </div>
            </fieldset>
            <ConsentTickView id="cbc-consent" checked={consent} onChange={setConsent} error={err.consent} consent={x.consent} consentLink={x.consentLink} href={`/${locale}/consent-notice`} />
            <button type="submit" disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-base bg-red px-6 text-body font-semibold text-white transition hover:brightness-110 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red sm:w-auto sm:min-w-[var(--width-btn)]" data-testid="callback-submit">
              <PhoneCall className="size-5" aria-hidden />
              {busy ? x.sending : x.submit}
            </button>
            <Notice text={notice} tone="error" />
          </form>
        )}
      </div>
    </div>
  );
}
