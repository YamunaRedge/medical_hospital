import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { IntlScope } from "@/components/intl-scope";
import { Band, PageHead } from "@/components/sections";
import { OrderTrack } from "@/components/store/order";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "store" });
  return { title: t("track"), robots: { index: false, follow: false } };
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ placed?: string }> }) {
  const { locale, id } = await params;
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) notFound();
  setRequestLocale(locale);
  const [t, tc, tp, sp] = await Promise.all([getTranslations("store"), getTranslations("common"), getTranslations("pages"), searchParams]);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("bookTest"), href: `/${locale}/book-test` }, { label: t("myOrders"), href: `/${locale}/book-test/orders` }, { label: t("track") }]} title={t("track")} />
      <Band>
        <IntlScope ns={["store", "signin", "reports", "pay"]}>
          <OrderTrack id={id} placed={sp.placed === "1"} />
        </IntlScope>
      </Band>
    </>
  );
}
