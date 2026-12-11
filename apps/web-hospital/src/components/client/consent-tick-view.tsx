"use client";

/**
 * The consent tick (DPDP) with its labels passed in. No next-intl here: a page that renders a form
 * from server-built text (the home call-back card) does not load the client i18n runtime.
 */
export function ConsentTickView({ id, checked, onChange, error, consent, consentLink, href }: { id: string; checked: boolean; onChange: (v: boolean) => void; error?: string; consent: string; consentLink: string; href: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex items-start gap-3 text-body">
        <input id={id} type="checkbox" className="mt-1 size-5 shrink-0 accent-[var(--color-navy)]" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-invalid={!!error} data-testid="consent-tick" />
        <span>
          {consent}{" "}
          <a href={href} target="_blank" rel="noopener" className="font-semibold text-navy underline">
            {consentLink}
          </a>
        </span>
      </label>
      {error ? (
        <p className="text-small font-medium text-red" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
