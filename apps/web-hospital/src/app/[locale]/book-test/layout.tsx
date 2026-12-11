import { StoreStrip } from "@/components/store/store-strip";

export default async function BookTestLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <>
      <StoreStrip kind="lab" locale={locale} />
      {children}
    </>
  );
}
