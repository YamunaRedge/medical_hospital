"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const COOKIE = "nmh_consent";
const YEAR = 60 * 60 * 24 * 365;

/**
 * Two small site-wide jobs, kept out of the critical path:
 *  - registers the offline-fallback service worker (production only);
 *  - asks once whether website analytics may be used (GA4 stays off until "Accept": lib/analytics).
 * Labels come from the server, so no i18n runtime is shipped for this.
 */
export function SiteClient({ labels, privacyHref }: { labels: { text: string; accept: string; decline: string; more: string }; privacyHref: string }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    try {
      setAsk(!document.cookie.split("; ").some((c) => c.startsWith(`${COOKIE}=`)));
    } catch {
      setAsk(false);
    }
  }, []);
  if (!ask) return null;
  const choose = (v: "analytics" | "essential") => {
    document.cookie = `${COOKIE}=${v}; path=/; max-age=${YEAR}; samesite=lax`;
    setAsk(false);
  };
  return (
    <div role="region" aria-label={labels.more} className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 px-4 md:bottom-4 md:left-auto md:right-24 md:max-w-md" data-print="hide" data-testid="consent-bar">
      <div className="rounded-panel bg-white p-4 text-small text-ink shadow-[0_12px_40px_-12px_rgba(1,28,54,0.45)] ring-1 ring-line">
        <p>
          {labels.text}{" "}
          <Link prefetch={false} href={privacyHref} className="font-semibold text-navy underline">
            {labels.more}
          </Link>
        </p>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => choose("analytics")} className="h-11 flex-1 rounded-base bg-navy px-4 font-semibold text-white">
            {labels.accept}
          </button>
          <button type="button" onClick={() => choose("essential")} className="h-11 flex-1 rounded-base border border-line px-4 font-semibold text-navy">
            {labels.decline}
          </button>
        </div>
      </div>
    </div>
  );
}
