import { Quote } from "lucide-react";
import { Photo } from "@/components/sections";
import type { Media } from "@/lib/types";

export type Story = {
  id: string;
  displayNameTe: string;
  displayNameEn: string;
  quoteTe: string;
  quoteEn: string;
  media?: Media | null;
  department?: { slug: string; nameTe: string; nameEn: string } | null;
};

type Tile = { key: string; kind: "photo" | "soft" | "deep"; story: Story };

/**
 * "Patients speak": two rows of story and photo tiles that drift sideways on their own (the first row
 * left, the second right), pausing on hover. No swipe or scroll: the rows only move by themselves. With
 * reduced motion they stand still and wrap. The second copy of each row only makes the loop seamless and
 * is hidden from screen readers.
 */
export function PatientsSpeak({ stories, locale }: { stories: Story[]; locale: string }) {
  const en = locale === "en";
  const tiles: Tile[] = [];
  stories.forEach((s, i) => {
    if (s.media) tiles.push({ key: `${s.id}-p`, kind: "photo", story: s });
    tiles.push({ key: `${s.id}-q`, kind: i % 3 === 1 ? "deep" : "soft", story: s });
  });
  const half = Math.ceil(tiles.length / 2);
  const rows = [tiles.slice(0, half), tiles.slice(half)].filter((r) => r.length);

  return (
    <div className="space-y-5 md:space-y-6" data-testid="patients-speak">
      {rows.map((row, r) => (
        <div key={r} className={`marquee relative overflow-hidden ${r === 1 ? "marquee-reverse" : ""}`} data-row={r}>
          <div className="marquee-track" style={{ animationDuration: `${row.length * 9}s` }}>
            {[0, 1].map((copy) => (
              <ul key={copy} className={`flex shrink-0 gap-5 pr-5 md:gap-6 md:pr-6 ${copy ? "marquee-copy" : ""}`} aria-hidden={copy ? true : undefined}>
                {row.map((t) => (
                  <li key={t.key} className="shrink-0" data-tile={t.kind}>
                    <TileView tile={t} en={en} locale={locale} />
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function TileView({ tile, en, locale }: { tile: Tile; en: boolean; locale: string }) {
  const s = tile.story;
  const name = en ? s.displayNameEn : s.displayNameTe;
  const dept = s.department ? (en ? s.department.nameEn : s.department.nameTe) : "";
  if (tile.kind === "photo") {
    return (
      <figure className="relative h-60 w-56 overflow-hidden rounded-[22px] bg-soft md:h-72 md:w-64">
        <Photo media={s.media} locale={locale} sizes="256px" className="absolute inset-0" />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-hero/80 via-transparent to-transparent" aria-hidden />
        <figcaption className="absolute inset-x-0 bottom-0 p-4 text-small font-semibold text-white">{name}</figcaption>
      </figure>
    );
  }
  const deep = tile.kind === "deep";
  return (
    <figure className={`flex h-60 w-[19rem] flex-col rounded-[22px] p-6 md:h-72 md:w-[26rem] md:p-8 ${deep ? "bg-gradient-to-br from-navy to-navy-deep text-white" : "bg-[#e3eef8] text-ink"}`}>
      <div className="flex items-center justify-between gap-3">
        {dept ? <p className={`truncate text-small font-semibold uppercase tracking-wide ${deep ? "text-sky" : "text-navy"}`}>{dept}</p> : <span />}
        <Quote className={`size-7 shrink-0 ${deep ? "text-white/30" : "text-navy/25"}`} aria-hidden />
      </div>
      <blockquote className={`mt-3 line-clamp-4 text-body leading-relaxed md:mt-4 md:text-[1.125rem] ${deep ? "text-white/90" : "text-ink/85"}`}>{en ? s.quoteEn : s.quoteTe}</blockquote>
      <figcaption className={`mt-auto pt-4 text-small font-bold ${deep ? "text-white" : "text-navy"}`}>{name}</figcaption>
    </figure>
  );
}
