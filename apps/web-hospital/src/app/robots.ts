import type { MetadataRoute } from "next";
import { hospitalSiteUrl } from "@/lib/deployment-urls";

const SITE = hospitalSiteUrl();

/** Public pages are open to search engines; the API proxy, personal and system pages are not. */
export default function robots(): MetadataRoute.Robots {
  const personal = ["cart", "checkout", "orders"].flatMap((p) => ["te", "en"].flatMap((l) => [`/${l}/book-test/${p}`, `/${l}/pharmacy/${p}`]));
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/v1/", "/api/", "/te/design-system", "/en/design-system", "/te/search?", "/en/search?", ...personal] }],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
