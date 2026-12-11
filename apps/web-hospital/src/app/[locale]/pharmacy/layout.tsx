import { StoreStrip } from "@/components/store/store-strip";

export default async function PharmacyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <>
      <StoreStrip kind="pharmacy" locale={locale} />
      {children}
    </>
  );
}
