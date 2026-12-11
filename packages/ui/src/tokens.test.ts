import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colors, layout, radii } from "./tokens.ts";

const css = readFileSync(new URL("./styles/tokens.css", import.meta.url), "utf8");
const cssVar = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim();

describe("design tokens", () => {
  it("tokens.css carries exactly the palette in tokens.ts (no stray colours)", () => {
    const map: Record<string, string> = { navy: colors.navy, "navy-deep": colors.navyDeep, "navy-hero": colors.navyHero, red: colors.red, bg: colors.bg, soft: colors.soft, line: colors.border, ink: colors.text, "muted-foreground": colors.muted, sky: colors.sky, whatsapp: colors.whatsapp };
    for (const [k, v] of Object.entries(map)) expect(cssVar(`color-${k}`)?.toUpperCase(), k).toBe(v.toUpperCase());
    // Every other colour token is a shadcn semantic alias of a brand token (or white): nothing new.
    for (const m of css.matchAll(/--color-([a-z-]+):\s*([^;]+);/g)) {
      if (m[1]! in map) continue;
      expect(m[2]!.trim(), m[1]).toMatch(/^(var\(--color-[a-z-]+\)|#FFFFFF)$/);
      const ref = /var\(--color-([a-z-]+)\)/.exec(m[2]!)?.[1];
      if (ref) expect(Object.keys(map), `${m[1]} -> ${ref}`).toContain(ref);
    }
  });

  it("layout and radii match", () => {
    expect(cssVar("container-page")).toBe(`${layout.maxWidth}px`);
    expect(cssVar("radius-base")).toBe(`${radii.base}px`);
    expect(cssVar("radius-panel")).toBe(`${radii.panel}px`);
    expect(css).toContain(`--gutter: ${layout.gutterMobile}px`);
    expect(css).toContain(`--gutter: ${layout.gutterDesktop}px`);
  });

  it("brand colours meet contrast on white (body text 4.5:1+)", () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    };
    const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    for (const c of [colors.navy, colors.red, colors.text, colors.muted, colors.whatsapp]) expect(ratio(c, "#FFFFFF"), c).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colors.muted, colors.bg)).toBeGreaterThanOrEqual(4.5);
  });
});
