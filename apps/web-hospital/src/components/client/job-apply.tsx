"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FileText } from "lucide-react";
import { ApiError, patientApi, unwrap, PH } from "@/lib/client-api";
import { acceptable, uploadFile } from "@/lib/upload";
import { Gate } from "./gate";
import { Done, Field, inputCls, Notice, Submit } from "./ui";

function ApplyInner({ slug }: { slug: string }) {
  const t = useTranslations("careers");
  const tf = useTranslations("forms");
  const [f, setF] = useState({ name: "", email: "", note: "" });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);
  if (done) return <Done title={t("applied")} sub={t("appliedSub")} testId="apply-done" />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (f.name.trim().length < 2) e2.name = tf("errName");
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) e2.email = tf("errEmail");
    if (!acceptable("resume", file)) e2.cv = t("errCv");
    setErr(e2);
    if (Object.keys(e2).length) return;
    setNotice("");
    try {
      setBusy(t("uploading"));
      const resumeFileId = await uploadFile("resume", file!);
      setBusy(tf("sending"));
      await unwrap(patientApi.POST("/v1/public/jobs/{slug}/applications", { params: { header: PH, path: { slug } }, body: { name: f.name.trim(), email: f.email.trim() || null, resumeFileId, coverNote: f.note.trim() || null } }));
      setDone(true);
    } catch (x) {
      setNotice(x instanceof ApiError && x.status === 409 ? (x.message.includes("closed") ? t("closed") : t("already")) : x instanceof ApiError && x.code === "unsupported_media_type" ? t("errCv") : tf("error"));
    } finally {
      setBusy("");
    }
  };
  return (
    <form className="grid gap-4" noValidate onSubmit={submit} data-testid="apply-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="ap-name" label={tf("name")} error={err.name}>
          <input id="ap-name" className={inputCls} autoComplete="name" value={f.name} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} aria-invalid={!!err.name} />
        </Field>
        <Field id="ap-email" label={tf("email")} error={err.email}>
          <input id="ap-email" type="email" className={inputCls} autoComplete="email" value={f.email} onChange={(e) => setF((p) => ({ ...p, email: e.target.value }))} aria-invalid={!!err.email} />
        </Field>
      </div>
      <Field id="ap-cv" label={t("cv")} error={err.cv}>
        <input id="ap-cv" type="file" accept="application/pdf" className={`${inputCls} h-auto py-2 file:mr-3 file:h-9 file:rounded-base file:border-0 file:bg-soft file:px-3 file:text-navy`} onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-invalid={!!err.cv} />
      </Field>
      <Field id="ap-note" label={t("note")}>
        <textarea id="ap-note" rows={3} maxLength={2000} className={`${inputCls} h-auto py-3`} value={f.note} onChange={(e) => setF((p) => ({ ...p, note: e.target.value }))} />
      </Field>
      <div className="flex items-center gap-3">
        <Submit busy={!!busy} testId="apply-submit">
          <FileText className="size-4" aria-hidden />
          {t("apply")}
        </Submit>
        {busy ? <span className="text-small text-muted-foreground" role="status">{busy}</span> : null}
      </div>
      <Notice text={notice} tone="error" />
    </form>
  );
}

export function JobApply({ slug, open }: { slug: string; open: boolean }) {
  const t = useTranslations("careers");
  if (!open) return <Notice text={t("closed")} />;
  return (
    <Gate title={t("apply")} sub={t("applySub")}>
      {() => <ApplyInner slug={slug} />}
    </Gate>
  );
}
