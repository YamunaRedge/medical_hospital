function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host.endsWith(".localhost") || host === "::1" || host === "0.0.0.0" || /^127(?:\.\d{1,3}){3}$/.test(host);
}

export function resolvePublicUrl(
  value: string | undefined,
  variable: string,
  production: boolean,
  localFallback?: string,
): string | null {
  const candidate = value?.trim();
  if (!candidate) return production ? null : localFallback ?? null;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(`${variable} must be an absolute URL`);
  }

  if (production && (url.protocol !== "https:" || isLocalHostname(url.hostname))) {
    throw new Error(`${variable} must be a public HTTPS URL in production`);
  }

  return candidate.replace(/\/+$/, "");
}
