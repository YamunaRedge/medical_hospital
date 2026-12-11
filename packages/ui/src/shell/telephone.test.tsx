import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SiteFooter } from "./site-footer";
import { telHref } from "./telephone";

vi.mock("next/image", () => ({
  default: (props: { src: string; alt: string; width: number; height: number; className?: string }) =>
    createElement("img", props),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode; [key: string]: unknown }) =>
    createElement("a", { ...props, href }, children),
}));

describe("footer telephone links", () => {
  it("preserves the current normalization for valid formatted phone strings", () => {
    expect(telHref("0861-2300000 (sample)")).toBe("tel:08612300000");
    expect(telHref("+91 861-230-0000")).toBe("tel:+918612300000");
    expect(telHref("108")).toBe("tel:108");
  });

  it.each([null, undefined, 108, {}, [], "", "   ", "call us", "12", "1234567890123456"])(
    "does not create a telephone URL for unexpected or invalid value %p",
    (value) => {
      expect(telHref(value)).toBeNull();
    },
  );

  it("renders the remaining footer when phone values are not strings", () => {
    const html = renderToStaticMarkup(
      createElement(SiteFooter, {
        logo: { src: "/logo.png", width: 380, height: 123 },
        siteName: "Hospital",
        tagline: "Tagline",
        address: "Address",
        landmarks: [],
        contact: {
          emergency: null,
          ambulance: 108,
          reception: { phone: "0861-2300000" },
          whatsapp: "",
          mapsUrl: "https://maps.google.com/",
        },
        labels: {
          emergency: "Emergency",
          ambulance: "Ambulance",
          enquiry: "Enquiry",
          directions: "Directions",
          timings: "Timings",
        },
        groups: [],
        timings: [],
        legal: "Legal",
      }),
    );

    expect(html).toContain("Emergency");
    expect(html).toContain("Address");
    expect(html).toContain("Legal");
    expect(html).not.toContain("tel:null");
    expect(html).not.toContain("tel:undefined");
    expect(html).not.toContain("[object Object]");
  });
});
