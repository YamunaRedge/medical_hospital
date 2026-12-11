"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { LogOut } from "lucide-react";
import { ApiError, patientApi, unwrap, PH } from "@/lib/client-api";
import { digits, Field, inputCls, MOBILE, Notice, Submit } from "./ui";

export interface Me {
  userId: string;
  displayName: string;
  patientId: string | null;
  roles: string[];
}

/** The patient session on this site (the patient portal's sign-in, through the /v1 proxy). */
export function useMe() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const refresh = useCallback(async () => {
    try {
      const r = await unwrap<Me>(patientApi.GET("/v1/auth/me", { params: { header: PH } }));
      setMe(r.roles.includes("patient") ? r : null);
      return r;
    } catch {
      setMe(null);
      return null;
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const signOut = useCallback(async () => {
    await patientApi.POST("/v1/auth/logout", { params: { header: PH } }).catch(() => undefined);
    setMe(null);
    window.dispatchEvent(new Event("nmh:signout")); // stores drop the last account's cart
  }, []);
  return { me, refresh, signOut };
}

/**
 * Mobile + SMS code sign-in. With `needPatient`, a first-time account also gives its name, age
 * and gender once, so the hospital can open its record (POST /v1/patients links it to the account).
 */
export function SignIn({ onSignedIn, needPatient = false, title, sub }: { onSignedIn: (me: Me) => void; needPatient?: boolean; title?: string; sub?: string }) {
  const t = useTranslations("signin");
  const locale = useLocale();
  const [step, setStep] = useState<"mobile" | "code" | "register">("mobile");
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [reg, setReg] = useState({ name: "", age: "", gender: "female" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const finish = async () => {
    const me = await unwrap<Me>(patientApi.GET("/v1/auth/me", { params: { header: PH } }));
    if (needPatient && !me.patientId) return setStep("register");
    onSignedIn(me);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!MOBILE.test(mobile)) return setErr({ mobile: t("errMobile") });
    setErr({});
    setBusy(true);
    try {
      const r = await unwrap<{ demoCode?: string }>(patientApi.POST("/v1/auth/otp/request", { body: { mobile } }));
      // DEMO build: the API gives the mock code; fill it in and say so.
      if (r.demoCode) setCode(r.demoCode);
      setNotice(r.demoCode ? t("demoCode", { code: r.demoCode }) : t("codeSent", { mobile }));
      setStep("code");
    } catch (x) {
      setNotice(x instanceof ApiError && x.status === 429 ? t("tooMany") : x instanceof ApiError && x.status === 400 ? t("errMobile") : (x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setErr({ code: t("errCode") });
    setErr({});
    setBusy(true);
    try {
      await unwrap(patientApi.POST("/v1/auth/otp/verify", { body: { mobile, code, portal: "portal_patient" } }));
      await finish();
    } catch (x) {
      if (x instanceof ApiError && x.status === 429) setNotice(t("tooMany"));
      else setErr({ code: t("errCode") });
    } finally {
      setBusy(false);
    }
  };

  const register = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (reg.name.trim().length < 2) e2.name = t("errName");
    const age = Number(reg.age);
    if (!reg.age || !Number.isInteger(age) || age < 0 || age > 120) e2.age = t("errAge");
    setErr(e2);
    if (Object.keys(e2).length) return;
    setBusy(true);
    try {
      await unwrap(patientApi.POST("/v1/patients", { params: { header: PH }, body: { name: reg.name.trim(), mobile, ageYears: age, gender: reg.gender, preferredLocale: locale === "en" ? "en" : "te" } as never }));
      await finish();
    } catch (x) {
      setNotice((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="signin">
      {step !== "register" ? (
        <div>
          <p className="text-h3 font-bold text-ink">{title ?? t("title")}</p>
          <p className="mt-1 text-body text-muted-foreground">{sub ?? t("sub")}</p>
        </div>
      ) : (
        <div>
          <p className="text-h3 font-bold text-ink">{t("registerTitle")}</p>
          <p className="mt-1 text-body text-muted-foreground">{t("registerSub")}</p>
        </div>
      )}
      {step === "mobile" ? (
        <form className="grid gap-4 sm:max-w-md" noValidate onSubmit={send}>
          <Field id="si-mobile" label={t("mobile")} error={err.mobile}>
            <input id="si-mobile" className={`${inputCls} tracking-wider`} inputMode="numeric" autoComplete="tel-national" maxLength={10} value={mobile} onChange={(e) => setMobile(digits(e.target.value, 10))} aria-invalid={!!err.mobile} aria-describedby={err.mobile ? "si-mobile-err" : undefined} />
          </Field>
          <Submit busy={busy} testId="signin-send">
            {t("sendCode")}
          </Submit>
        </form>
      ) : null}
      {step === "code" ? (
        <form className="grid gap-4 sm:max-w-md" noValidate onSubmit={verify}>
          <Field id="si-code" label={t("code")} error={err.code}>
            <input id="si-code" className={`${inputCls} h-14 text-center text-h3 tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(digits(e.target.value, 6))} aria-invalid={!!err.code} />
          </Field>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="h-12 rounded-base border border-line px-4 text-body text-navy hover:bg-soft" onClick={() => setStep("mobile")}>
              {t("change")}
            </button>
            <Submit busy={busy} className="flex-1" testId="signin-verify">
              {t("verify")}
            </Submit>
          </div>
        </form>
      ) : null}
      {step === "register" ? (
        <form className="grid gap-4 sm:max-w-md" noValidate onSubmit={register}>
          <Field id="si-name" label={t("name")} error={err.name}>
            <input id="si-name" className={inputCls} autoComplete="name" value={reg.name} onChange={(e) => setReg((r) => ({ ...r, name: e.target.value }))} aria-invalid={!!err.name} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="si-age" label={t("age")} error={err.age}>
              <input id="si-age" className={inputCls} inputMode="numeric" maxLength={3} value={reg.age} onChange={(e) => setReg((r) => ({ ...r, age: digits(e.target.value, 3) }))} aria-invalid={!!err.age} />
            </Field>
            <Field id="si-gender" label={t("gender")}>
              <select id="si-gender" className={inputCls} value={reg.gender} onChange={(e) => setReg((r) => ({ ...r, gender: e.target.value }))}>
                {(["female", "male", "other"] as const).map((g) => (
                  <option key={g} value={g}>
                    {t(`genders.${g}`)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Submit busy={busy} testId="signin-register">
            {t("register")}
          </Submit>
        </form>
      ) : null}
      <Notice text={notice} />
    </div>
  );
}

export function SignedInBar({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const t = useTranslations("signin");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-base bg-soft px-4 py-3">
      <p className="text-body text-ink">{t("signedIn", { name: me.displayName })}</p>
      <button type="button" onClick={onSignOut} className="inline-flex h-11 items-center gap-2 rounded-base px-3 text-body font-semibold text-navy hover:bg-white">
        <LogOut className="size-4" aria-hidden />
        {t("signOut")}
      </button>
    </div>
  );
}
