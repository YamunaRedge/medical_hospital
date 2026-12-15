import { describe, expect, it } from "vitest";
import { apiBaseUrl, hospitalSiteUrl, optionalPublicUrl, resolvePublicUrl } from "./deployment-urls.ts";

describe("deployment URLs", () => {
  it("uses the public API URL on Render instead of a private URL", () => {
    expect(
      apiBaseUrl({
        RENDER: "true",
        API_INTERNAL_URL: "http://private-api",
        API_PUBLIC_URL: "https://nmh-api-ymls.onrender.com",
      }),
    ).toBe("https://nmh-api-ymls.onrender.com");
  });

  it("requires a public HTTPS API URL on Render", () => {
    expect(() => apiBaseUrl({ RENDER: "true", API_PUBLIC_URL: "http://localhost:4000" })).toThrow(
      /API_PUBLIC_URL must be a public HTTPS URL/,
    );
    expect(() => apiBaseUrl({ RENDER: "true" })).toThrow(/API_PUBLIC_URL is required/);
  });

  it("requires an explicit canonical URL on Render but retains the local fallback", () => {
    expect(hospitalSiteUrl({ PUBLIC_HOSPITAL_URL: "http://localhost:3000" })).toBe("http://localhost:3000");
    expect(hospitalSiteUrl({ RENDER: "true", PUBLIC_HOSPITAL_URL: "https://nmh-hospital.onrender.com" })).toBe(
      "https://nmh-hospital.onrender.com",
    );
    expect(() => hospitalSiteUrl({ RENDER: "true" })).toThrow(/PUBLIC_HOSPITAL_URL is required/);
  });

  it("keeps unavailable external portals out of Render URLs while preserving local fallbacks", () => {
    expect(optionalPublicUrl(undefined, "PUBLIC_COLLEGE_URL", "http://localhost:3001", {})).toBe("http://localhost:3001");
    expect(optionalPublicUrl(undefined, "PUBLIC_COLLEGE_URL", "http://localhost:3001", { RENDER: "true" })).toBeNull();
    expect(() => resolvePublicUrl("http://localhost:3001", "PUBLIC_COLLEGE_URL", true)).toThrow(
      /PUBLIC_COLLEGE_URL must be a public HTTPS URL/,
    );
    expect(() => resolvePublicUrl("https://[::1]", "PUBLIC_COLLEGE_URL", true)).toThrow(
      /PUBLIC_COLLEGE_URL must be a public HTTPS URL/,
    );
  });
});
