import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { IntlScope } from "@/components/intl-scope";
import { rupees, tx } from "@/lib/format";
import type { LabTest } from "@/lib/store";
import { AddToCart } from "./cart";

/** Test rows on one shared column template: name | sample + report time | price | add (10.5). */
export async function TestRows({ tests, locale }: { tests: LabTest[]; locale: string }) {
  const t = await getTranslations({ locale, namespace: "store" });
  return (
    <IntlScope ns={["store"]}>
      <ul className="divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="test-rows">
        {tests.map((x) => (
          <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_var(--width-price)] items-center gap-x-4 gap-y-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_200px_var(--width-price)_var(--width-btn)]" data-row data-testid="test-row">
            <div className="col-span-2 min-w-0 md:col-span-1">
              <Link prefetch={false} href={`/${locale}/book-test/test/${x.slug}`} className="block truncate text-body font-semibold text-ink hover:text-navy hover:underline">
                {tx(x, "name", locale)}
              </Link>
              <p className="truncate text-small text-muted-foreground">{x.fastingHours ? t("fasting") : tx(x, "sampleType", locale)}</p>
            </div>
            <span className="text-small text-muted-foreground">{t("report", { hours: x.turnaroundHours })}</span>
            <span className="text-right text-body font-semibold tabular-nums text-ink">{rupees(x.pricePaise)}</span>
            <div className="col-span-2 md:col-span-1">
              <AddToCart kind="lab" item={{ labTestId: x.id }} />
            </div>
          </li>
        ))}
      </ul>
    </IntlScope>
  );
}
