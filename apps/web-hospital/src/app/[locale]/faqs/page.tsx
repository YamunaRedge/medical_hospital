import { FaqSearch } from "@/components/client/info-tools";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band } from "@/components/sections";
import { get } from "@/lib/api";
import { tx } from "@/lib/format";
import type { Faq } from "@/lib/types";

export const revalidate = 60;

const r = infoRoute({
  key: "hospital.faqs",
  path: "/faqs",
  group: "patientInfo",
  extra: async (_p, locale) => {
    const faqs = (await get<{ items: Faq[] }>("/v1/public/faqs", { params: { query: { scope: "general" } }, tags: ["faqs"] })).items;
    const items = faqs.map((f) => ({ id: f.id, q: tx(f, "question", locale), a: tx(f, "answer", locale), group: f.groupKey ?? "general" }));
    return (
      <Band>
        <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }} />
        <IntlScope ns={["faqs"]}>
          <FaqSearch items={items} />
        </IntlScope>
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
