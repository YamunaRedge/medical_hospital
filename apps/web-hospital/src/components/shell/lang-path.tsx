"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { UtilityStrip } from "@nmh/ui/shell/utility-strip";
import type { Contact, ShellLabels } from "@nmh/ui/shell/types";
import { track } from "@/lib/analytics";

/** The utility strip with a language link that keeps the same page, query and scroll position (10.2 #10). */
function Inner({ locale, labels, contact, collegeHref }: { locale: string; labels: ShellLabels; contact: Contact; collegeHref: string | null }) {
  const path = (usePathname() ?? `/${locale}`).replace(/^\/(te|en)(?=\/|$)/, "");
  const qs = useSearchParams().toString();
  const other = locale === "te" ? "en" : "te";
  return (
    <div onClickCapture={(e) => (e.target as HTMLElement).closest("[data-testid=lang-switch]") && track("language_switch", { to: other })}>
      <UtilityStrip labels={labels} contact={contact} langHref={`/${other}${path}${qs ? `?${qs}` : ""}`} collegeHref={collegeHref} lang={locale} />
    </div>
  );
}

export function LangPath(props: { locale: string; labels: ShellLabels; contact: Contact; collegeHref: string | null }) {
  return (
    <Suspense fallback={<UtilityStrip {...props} langHref={`/${props.locale === "te" ? "en" : "te"}`} lang={props.locale} />}>
      <Inner {...props} />
    </Suspense>
  );
}
