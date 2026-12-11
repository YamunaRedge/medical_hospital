import { Quote } from "lucide-react";
import { infoRoute } from "@/components/info-route";
import { Band } from "@/components/sections";
import { get } from "@/lib/api";
import { tx } from "@/lib/format";

export const revalidate = 60;
interface Story {
  id: string;
  displayNameTe: string;
  displayNameEn: string;
  quoteTe: string;
  quoteEn: string;
}

/** Patient stories: the API returns only stories with recorded consent. */
const r = infoRoute({
  key: "hospital.stories",
  path: "/patient-stories",
  group: "about",
  extra: async (_p, locale) => {
    const items = (await get<{ items: Story[] }>("/v1/public/testimonials", { tags: ["testimonials"] })).items;
    return (
      <Band tone="soft">
        <ul className="grid gap-6 lg:grid-cols-3">
          {items.map((s) => (
            <li key={s.id} className="flex flex-col rounded-panel bg-white p-6 ring-1 ring-line md:p-8">
              <Quote className="size-8 text-sky" aria-hidden />
              <blockquote className="mt-3 flex-1 text-body leading-relaxed text-ink">“{tx(s, "quote", locale)}”</blockquote>
              <p className="mt-4 border-t border-line pt-3 text-small font-semibold text-navy">{tx(s, "displayName", locale)}</p>
            </li>
          ))}
        </ul>
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
