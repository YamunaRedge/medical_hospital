import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { IntlScope } from "@/components/intl-scope";
import { Band, PageHead } from "@/components/sections";
import { MyOrders } from "@/components/store/order";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "store" });
  return { title: t("myOrders"), robots: { index: false, follow: false } };
}

export default async function OrdersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, tp] = await Promise.all([getTranslations("store"), getTranslations("common"), getTranslations("pages")]);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("pharmacy"), href: `/${locale}/pharmacy` }, { label: t("myOrders") }]} title={t("myOrders")} />
      <Band>
        <IntlScope ns={["store", "signin", "reports"]}>
          <MyOrders kind="pharmacy" base={`/${locale}/pharmacy/orders`} />
        </IntlScope>
      </Band>
    </>
  );
}
