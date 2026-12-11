import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

/** Branded 404 (10.1): plain words and the next step. */
export default async function NotFound() {
  const locale = await getLocale();
  const tn = await getTranslations("nav");
  return (
    <section className="page py-20 text-center">
      <p className="text-display font-bold text-navy">404</p>
      <h1 className="mt-4 text-h1 font-bold">{locale === "en" ? "We could not find this page" : "ఈ పేజీ దొరకలేదు"}</h1>
      <p className="mx-auto mt-3 max-w-xl text-body text-muted-foreground">{locale === "en" ? "The link may be old. Use the buttons below or the menu." : "లింక్ పాతది కావచ్చు. క్రింది బటన్లు లేదా మెనూ వాడండి."}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link prefetch={false} href={`/${locale}`} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center rounded-base bg-navy px-5 text-body font-semibold text-white">
          {tn("home")}
        </Link>
        <Link prefetch={false} href={`/${locale}/doctors`} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center rounded-base border border-navy px-5 text-body font-semibold text-navy">
          {tn("doctors")}
        </Link>
      </div>
    </section>
  );
}
