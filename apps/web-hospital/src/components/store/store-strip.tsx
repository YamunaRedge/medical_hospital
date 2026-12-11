import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ClipboardList, FlaskConical, Pill } from "lucide-react";
import { IntlScope } from "@/components/intl-scope";
import { CartBadge, type Kind } from "./cart";

/** The store's own strip under the site header: which store, the cart, my orders. */
export async function StoreStrip({ kind, locale }: { kind: Kind; locale: string }) {
  const [tp, ts] = await Promise.all([getTranslations({ locale, namespace: "pages" }), getTranslations({ locale, namespace: "store" })]);
  const base = `/${locale}/${kind === "lab" ? "book-test" : "pharmacy"}`;
  const Icon = kind === "lab" ? FlaskConical : Pill;
  return (
    <div className="border-b border-line bg-soft/60" data-print="hide">
      <div className="page flex min-h-16 flex-wrap items-center justify-between gap-3 py-2">
        <Link prefetch={false} href={base} className="inline-flex items-center gap-2 text-h3 font-bold text-navy">
          <Icon className="size-6" aria-hidden />
          {kind === "lab" ? tp("bookTest") : tp("pharmacy")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link prefetch={false} href={`${base}/orders`} className="inline-flex h-12 items-center gap-2 rounded-base px-3 text-body font-semibold text-navy hover:bg-white">
            <ClipboardList className="size-5" aria-hidden />
            {ts("myOrders")}
          </Link>
          <IntlScope ns={["store"]}>
            <CartBadge kind={kind} href={`${base}/cart`} />
          </IntlScope>
        </div>
      </div>
    </div>
  );
}
