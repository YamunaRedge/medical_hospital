import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { IntlScope } from "@/components/intl-scope";
import { Band, PageHead } from "@/components/sections";
import { CartView } from "@/components/store/cart";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "store" });
  return { title: t("cart"), robots: { index: false, follow: false } };
}

export default async function CartPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, tp] = await Promise.all([getTranslations("store"), getTranslations("common"), getTranslations("pages")]);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("pharmacy"), href: `/${locale}/pharmacy` }, { label: t("cart") }]} title={t("cart")} />
      <Band>
        <IntlScope ns={["store"]}>
          <CartView kind="pharmacy" checkoutHref={`/${locale}/pharmacy/checkout`} browseHref={`/${locale}/pharmacy`} />
        </IntlScope>
      </Band>
    </>
  );
}
