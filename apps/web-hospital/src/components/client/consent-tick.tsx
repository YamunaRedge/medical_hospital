"use client";

import { useLocale, useTranslations } from "next-intl";
import { ConsentTickView } from "./consent-tick-view";

/** The consent tick every public form that takes a name and mobile shows (DPDP), with the notice link. */
export function ConsentTick({ id, checked, onChange, error }: { id: string; checked: boolean; onChange: (v: boolean) => void; error?: string }) {
  const t = useTranslations("forms");
  const locale = useLocale();
  return <ConsentTickView id={id} checked={checked} onChange={onChange} error={error} consent={t("consent")} consentLink={t("consentLink")} href={`/${locale}/consent-notice`} />;
}
