"use client";

import { SiteHeader } from "@nmh/ui/shell/site-header";
import type { NavItem, NavLink, ShellLabels } from "@nmh/ui/shell/types";
import { searchHrefFor, useSuggest } from "./use-suggest";

export function HeaderClient(props: {
  locale: string;
  labels: ShellLabels;
  nav: NavItem[];
  allPages: { title: string; links: NavLink[] }[];
  loginHref: string | null;
  typeLabels: Record<string, string>;
}) {
  const { locale, typeLabels } = props;
  const suggest = useSuggest(locale, typeLabels);
  return (
    <SiteHeader
      labels={props.labels}
      nav={props.nav}
      allPages={props.allPages}
      homeHref={`/${locale}`}
      loginHref={props.loginHref}
      emergencyHref={`/${locale}/emergency`}
      logo={{ src: "/logo.png", width: 380, height: 123 }}
      siteName={locale === "en" ? "Narayana Hospital" : "నారాయణ హాస్పిటల్"}
      suggest={suggest}
      overlayPath={`/${locale}`}
      searchHref={searchHrefFor(locale)}
    />
  );
}
