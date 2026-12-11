"use client";

/**
 * Admin sign-in: split screen (navy hero + form). Email or username and password, then the 6-digit
 * code: the authenticator app's, or in development the demo code the API returns (shown, marked
 * MOCK). Each role lands on its own start page; ?next= returns to the page that asked for sign-in.
 */
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, unwrap } from "./api";
import { useAuth } from "./auth";
import { Button, SolidPanel } from "./components/glass";
import { Field, TextInput } from "./components/form";
import { landingFor } from "./nav";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Wrong email or password.",
  account_locked: "Too many wrong tries. The account is locked for a while; try again later or ask a Super Admin.",
  forbidden: "This account cannot use the admin panel.",
  rate_limited: "Too many tries from this device. Wait a minute and try again.",
  validation_failed: "Fill in both fields.",
};

export function LoginScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { me, reload } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"password" | "code">("password");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  const raw = params.get("next") ?? "";
  const next = /^\/(?!\/)[\w\-/]*$/.test(raw) && !raw.startsWith("/login") ? raw : null;

  useEffect(() => {
    if (me) router.replace(next ?? landingFor(me.roles));
  }, [me, next, router]);
  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!identifier.trim() || !password) return setError(MESSAGES.validation_failed!);
    if (step === "code" && !/^\d{6}$/.test(code)) return setError("Enter the 6-digit code.");
    setBusy(true);
    try {
      await unwrap(api.POST("/v1/auth/login", { body: { identifier: identifier.trim(), password, portal: "portal_admin", ...(step === "code" ? { totp: code } : {}) } as never }));
      const m = await reload();
      if (m) router.replace(next ?? landingFor(m.roles));
    } catch (x) {
      if (x instanceof ApiError && x.code === "totp_required") {
        setStep("code");
        setDemoCode((x.details as { demoCode?: string } | undefined)?.demoCode ?? null);
      } else if (x instanceof ApiError && step === "code" && x.code === "invalid_credentials") {
        setError("That code is not right. Check it and try again.");
      } else {
        setError(x instanceof ApiError ? (MESSAGES[x.code] ?? x.message) : "Could not reach the server. Try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <section className="on-dark relative isolate flex flex-col justify-between overflow-hidden px-6 py-8 text-white sm:px-10 lg:m-4 lg:rounded-[28px] lg:px-14 lg:py-12" style={{ background: "linear-gradient(135deg,#0a2540,#0d3a66)" }} aria-label="Narayana Hospital admin">
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -right-24 -z-10 size-[28rem] rounded-full" style={{ background: "radial-gradient(circle, rgba(195,17,33,.5), rgba(195,17,33,0) 70%)" }} />
        <span className="inline-flex w-fit items-center rounded-[14px] bg-white px-3 py-2">
          <Image src="/admin/logo.png" alt="Narayana Hospital" width={380} height={123} priority className="h-9 w-auto" />
        </span>
        <div className="mt-10 lg:mt-0">
          <h1 className="text-[2rem] font-bold leading-tight sm:text-[2.5rem] lg:text-[3rem]">
            The hospital website, <em className="font-accent font-normal italic text-accent">managed</em> in one place.
          </h1>
          <p className="mt-4 max-w-lg text-base text-white/85 lg:text-lg">Doctors, departments, pages, bookings and requests from the website, for the people who look after them.</p>
        </div>
        <p className="mt-10 hidden items-center gap-2 text-sm text-white/75 lg:flex">
          <ShieldCheck className="size-4" aria-hidden />
          Staff only. Every sign-in and change is recorded.
        </p>
      </section>

      <div className="flex items-center justify-center px-4 py-8 sm:px-8">
        <SolidPanel as="div" className="w-full max-w-md !p-7 shadow-[0_20px_50px_rgba(2,63,117,.12)] sm:!p-9">
          <h2 className="text-2xl font-bold text-ink">{step === "password" ? "Sign in" : "Enter your code"}</h2>
          <p className="mt-1 text-[15px] text-muted">{step === "password" ? "Use your staff email or username." : "Step 2 of 2: the 6-digit code."}</p>
          <form className="mt-6 grid gap-4" onSubmit={submit} noValidate data-testid="login-form">
            {step === "password" ? (
              <>
                <Field id="identifier" label="Email or username" required>
                  <TextInput id="identifier" name="username" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoFocus />
                </Field>
                <Field id="password" label="Password" required>
                  <TextInput id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
              </>
            ) : (
              <>
                <Field id="code" label="6-digit code" required hint={demoCode ? undefined : "From your authenticator app."}>
                  <TextInput id="code" ref={codeRef} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="text-center text-xl font-bold tracking-[0.5em]" />
                </Field>
                {demoCode ? (
                  <p className="flex items-center gap-2 rounded-[14px] bg-[#fff4e0] px-3.5 py-2.5 text-sm text-[#8a4b00]" data-testid="demo-code">
                    <KeyRound className="size-4 shrink-0" aria-hidden />
                    Demo code (MOCK, development only): <strong className="tracking-widest">{demoCode}</strong>
                  </p>
                ) : null}
              </>
            )}
            {error ? (
              <p className="rounded-[14px] bg-[#fdecee] px-3.5 py-2.5 text-sm font-medium text-[#a10e1c]" role="alert" data-testid="login-error">
                {error}
              </p>
            ) : null}
            <Button type="submit" disabled={busy} className="mt-1 w-full" data-testid="login-submit">
              {busy ? "Signing in…" : step === "password" ? "Continue" : "Sign in"}
            </Button>
            {step === "code" ? (
              <Button
                variant="tertiary"
                onClick={() => {
                  setStep("password");
                  setCode("");
                  setError("");
                }}
              >
                Back
              </Button>
            ) : null}
          </form>
        </SolidPanel>
      </div>
    </div>
  );
}
