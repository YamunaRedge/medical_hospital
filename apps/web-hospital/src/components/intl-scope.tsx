import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";

/** Gives the client components inside it the listed message namespaces (only these reach the browser). */
export async function IntlScope({ ns, children }: { ns: string[]; children: React.ReactNode }) {
  const [locale, all] = await Promise.all([getLocale(), getMessages()]);
  return (
    <NextIntlClientProvider locale={locale} messages={Object.fromEntries(ns.map((k) => [k, all[k]]))} timeZone="Asia/Kolkata">
      {children}
    </NextIntlClientProvider>
  );
}
