import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { infoRoute } from "@/components/info-route";
import { Band, Panel } from "@/components/sections";

export const revalidate = 60;
const r = infoRoute({
  key: "hospital.privacy",
  path: "/privacy",
  group: "legal",
  extra: async (_p, locale) => {
    const t = await getTranslations({ locale, namespace: "pages" });
    return (
      <Band tone="soft">
        <Panel className="p-0 md:p-0">
          <ul className="divide-y divide-line">
            {(["dataRequest", "consent"] as const).map((k) => (
              <li key={k}>
                <Link prefetch={false} href={`/${locale}/${k === "dataRequest" ? "data-request" : "consent-notice"}`} className="flex min-h-16 items-center justify-between gap-4 px-6 text-body font-semibold text-navy hover:bg-soft">
                  {t(k)}
                  <ChevronRight className="size-5" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
