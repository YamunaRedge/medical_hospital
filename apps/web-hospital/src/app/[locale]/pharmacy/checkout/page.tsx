import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { IntlScope } from "@/components/intl-scope";
import { Band, PageHead, Panel } from "@/components/sections";
import { Checkout } from "@/components/store/checkout";
import { onlinePharmacy } from "@/lib/store";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "store" });
  return { title: t("checkoutTitle"), robots: { index: false, follow: false } };
}

export const dynamic = "force-dynamic";

export default async function CheckoutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, tp] = await Promise.all([getTranslations("store"), getTranslations("common"), getTranslations("pages")]);
  const online = await onlinePharmacy();
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("pharmacy"), href: `/${locale}/pharmacy` }, { label: t("cart"), href: `/${locale}/pharmacy/cart` }, { label: t("checkoutTitle") }]} title={t("checkoutTitle")} />
      <Band>
        <Panel>
          <IntlScope ns={["store", "signin", "forms", "common"]}>
            <Checkout kind="pharmacy" onlinePharmacy={online} ordersBase={`/${locale}/pharmacy/orders`} />
          </IntlScope>
        </Panel>
      </Band>
    </>
  );
}
