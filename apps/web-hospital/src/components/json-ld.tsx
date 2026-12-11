import { jsonLdText } from "@/lib/json-ld";

/** JSON-LD script with the data escaped (see lib/json-ld.ts). */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(data) }} />;
}
