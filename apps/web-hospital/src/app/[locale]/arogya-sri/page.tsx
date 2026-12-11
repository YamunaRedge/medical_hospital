import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ClipboardCheck } from "lucide-react";
import { CallButton } from "@/components/actions";
import { infoRoute } from "@/components/info-route";
import { get } from "@/lib/api";
import { tel } from "@/lib/format";
import type { Scheme } from "@/lib/types";

export const revalidate = 60;

const r = infoRoute({
  key: "hospital.arogyasri",
  path: "/arogya-sri",
  group: "patientInfo",
  actions: async (locale) => {
    const [tp, ti, schemes] = await Promise.all([getTranslations({ locale, namespace: "pages" }), getTranslations({ locale, namespace: "info" }), get<{ items: Scheme[] }>("/v1/public/schemes", { tags: ["schemes"] }).then((x) => x.items)]);
    const helpdesk = schemes.find((s) => s.slug === "dr-ysr-aarogyasri")?.helpdeskPhone ?? "";
    return (
      <>
        <Link prefetch={false} href={`/${locale}/arogya-sri/eligibility`} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base bg-navy px-5 text-body font-semibold text-white hover:bg-navy-deep">
          <ClipboardCheck className="size-5" aria-hidden />
          {tp("arogyasriCheck")}
        </Link>
        {helpdesk ? <CallButton label={ti("call", { phone: helpdesk })} href={tel(helpdesk)} t="outline" className="text-navy" /> : null}
      </>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
