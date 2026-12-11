import { expect, test } from "@playwright/test";

/**
 * Rate limits cannot be dodged through the site's /v1 proxy by sending a made-up X-Forwarded-For.
 * Next's rewrite proxy does not write the visitor's address into that header, so the API must NOT
 * trust it from the site (TRUST_PROXY=false locally). In a deployment an edge proxy (nginx) must
 * overwrite X-Forwarded-For with the real address and TRUST_PROXY must name exactly that proxy
 * (KNOWN_ISSUES, M5). Uses the public queue lookup (60/min per client IP).
 */
const API = process.env.API_URL ?? "http://localhost:4000";

test("a spoofed X-Forwarded-For through the site does not buy a fresh rate-limit bucket", async ({ request }) => {
  test.setTimeout(120_000);
  const dept = ((await (await fetch(`${API}/v1/public/departments`, { headers: { "x-nmh-portal": "web_hospital" } })).json()) as { items: { id: string }[] }).items[0]!.id;
  const lookup = (ip: string) => request.get(`/v1/queue/${dept}/number/9999`, { headers: { "x-forwarded-for": ip, "x-nmh-portal": "web_hospital" } });
  const codes: number[] = [];
  // Every request claims to come from a different address; the limit must still apply.
  for (let i = 0; i < 62; i++) codes.push((await lookup(`198.51.100.${(i % 250) + 1}`)).status());
  expect(codes, `statuses: ${[...new Set(codes)].join(",")}`).toContain(429);
});
