import Image from "next/image";
import Link from "next/link";
import type { Contact, NavLink } from "./types";
import { telHref } from "./telephone";

type FooterContact = Omit<Contact, "emergency" | "ambulance" | "reception"> & {
  emergency: unknown;
  ambulance: unknown;
  reception: unknown;
};

/** Rich footer: contact, timings, every page group, address with landmarks. */
export function SiteFooter({
  logo,
  siteName,
  tagline,
  address,
  landmarks,
  contact,
  labels,
  groups,
  timings,
  legal,
}: {
  logo: { src: string; width: number; height: number };
  siteName: string;
  tagline: string;
  address: string;
  landmarks: string[];
  contact: FooterContact;
  labels: { emergency: string; ambulance: string; enquiry: string; directions: string; timings: string };
  groups: { title: string; links: NavLink[] }[];
  timings: { label: string; value: string }[];
  legal: string;
}) {
  const phoneContent = (value: unknown) => {
    if (typeof value !== "string") return null;
    const href = telHref(value);
    return href ? <a className="font-semibold hover:underline" href={href}>{value}</a> : value;
  };

  return (
    <footer className="mt-24 bg-navy-hero pb-24 text-white md:pb-0">
      <div className="page grid gap-12 py-14 lg:grid-cols-[400px_minmax(0,1fr)]">
        <div>
          <div className="inline-flex rounded-base bg-white p-3">
            <Image src={logo.src} alt={siteName} width={logo.width} height={logo.height} className="h-10 w-auto" />
          </div>
          <p className="mt-4 text-body text-white/85">{tagline}</p>
          <dl className="mt-6 space-y-3 text-body">
            <div className="flex justify-between gap-4 border-b border-white/15 pb-3">
              <dt className="text-white/70">{labels.emergency}</dt>
              <dd>
                {phoneContent(contact.emergency)}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-white/15 pb-3">
              <dt className="text-white/70">{labels.ambulance}</dt>
              <dd>
                {phoneContent(contact.ambulance)}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-white/15 pb-3">
              <dt className="text-white/70">{labels.enquiry}</dt>
              <dd>
                {phoneContent(contact.reception)}
              </dd>
            </div>
          </dl>
          <p className="mt-6 text-body text-white/85">{address}</p>
          <ul className="mt-2 space-y-1 text-small text-white/70">
            {landmarks.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <a href={contact.mapsUrl} target="_blank" rel="noopener" className="mt-4 inline-flex h-11 items-center rounded-base border border-white/40 px-4 text-small font-semibold hover:bg-white/10">
            {labels.directions}
          </a>
        </div>
        <div className="grid gap-10 sm:grid-cols-2 xl:grid-cols-4">
          {groups.map((g) => (
            <div key={g.title} className="min-w-0">
              <p className="text-small font-semibold uppercase tracking-wide text-sky">{g.title}</p>
              <ul className="mt-3 space-y-2">
                {g.links.map((l) => (
                  <li key={l.href}>
                    <Link prefetch={false} href={l.href} target={l.external ? "_blank" : undefined} className="text-body text-white/85 hover:text-white hover:underline underline-offset-4">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="min-w-0">
            <p className="text-small font-semibold uppercase tracking-wide text-sky">{labels.timings}</p>
            <dl className="mt-3 space-y-2 text-body">
              {timings.map((t) => (
                <div key={t.label}>
                  <dt className="text-white/70">{t.label}</dt>
                  <dd>{t.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
      <div className="border-t border-white/15">
        <p className="page py-5 text-small text-white/65">{legal}</p>
      </div>
    </footer>
  );
}
