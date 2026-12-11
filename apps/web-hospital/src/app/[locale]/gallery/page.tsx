import { Band, Photo } from "@/components/sections";
import { InfoPage } from "@/components/info";
import { get } from "@/lib/api";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { tx } from "@/lib/format";
import { routing } from "@/i18n/routing";
import { pageMeta, type InfoPageData } from "@/lib/pages";
import type { Media } from "@/lib/types";

export const revalidate = 60;
interface Item {
  id: string;
  category: string;
  captionTe: string | null;
  captionEn: string | null;
  media: Media | null;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  return pageMeta(locale, "/gallery", locale === "en" ? "Hospital gallery" : "ఆసుపత్రి గ్యాలరీ", locale === "en" ? "Photos of the hospital and facilities" : "ఆసుపత్రి మరియు సౌకర్యాల చిత్రాలు");
}

export default async function GalleryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const page: InfoPageData = {
    key: "hospital.gallery",
    titleTe: "ఆసుపత్రి గ్యాలరీ",
    titleEn: "Hospital gallery",
    updatedAt: new Date(0).toISOString(),
    blocks: [],
  };
  const extra = async () => {
    const items = (await get<{ items: Item[] }>("/v1/public/gallery", { params: { query: { site: "hospital" } }, tags: ["gallery"] })).items.filter((i) => i.media);
    return (
      <Band>
        {/* A few large photos per row, captions under each (10.1: photography leads). */}
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((i) => (
            <li key={i.id}>
              <figure>
                <Photo media={i.media} locale={locale} sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" className="aspect-[4/3] rounded-panel bg-soft" duotone={i.media!.url.endsWith(".svg")} />
                <figcaption className="mt-2 text-small text-muted-foreground">{tx(i, "caption", locale)}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </Band>
    );
  };
  return (
    <InfoPage page={page} locale={locale} path="/gallery" crumbs={[{ label: locale === "en" ? "About" : "గురించి" }]}>
      {await extra()}
    </InfoPage>
  );
}
