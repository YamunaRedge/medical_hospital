import { resolvePublicUrl } from "./public-url";

type Environment = Readonly<Record<string, string | undefined>>;

export { resolvePublicUrl } from "./public-url";

export function apiBaseUrl(source: Environment = process.env): string {
  if (source.RENDER === "true") {
    const url = resolvePublicUrl(source.API_PUBLIC_URL, "API_PUBLIC_URL", true);
    if (!url) throw new Error("API_PUBLIC_URL is required on Render");
    return url;
  }

  return source.API_INTERNAL_URL ?? source.API_PUBLIC_URL ?? "http://localhost:4000";
}

export function hospitalSiteUrl(source: Environment = process.env): string {
  const url = resolvePublicUrl(
    source.PUBLIC_HOSPITAL_URL,
    "PUBLIC_HOSPITAL_URL",
    source.RENDER === "true",
    "http://localhost:3000",
  );
  if (!url) throw new Error("PUBLIC_HOSPITAL_URL is required on Render");
  return url;
}

export function optionalPublicUrl(
  value: string | undefined,
  variable: string,
  localFallback: string,
  source: Environment = process.env,
): string | null {
  return resolvePublicUrl(value, variable, source.RENDER === "true", localFallback);
}
