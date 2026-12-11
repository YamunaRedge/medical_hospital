/**
 * Design tokens (BUILD_PROMPT 10.1, 10.5): the ONE source for colours, type, spacing and radii.
 * styles/tokens.css mirrors these values into Tailwind (@theme) and the daisyUI theme; the
 * tokens test keeps the two in sync, so no library default colour can leak in.
 */
export const colors = {
  navy: "#023F75",
  navyDeep: "#012A4F",
  navyHero: "#011C36",
  red: "#C31121",
  bg: "#F5F8FC",
  soft: "#E6EEF7",
  border: "#D4E0EE",
  text: "#0B1F36",
  muted: "#4A5D75",
  sky: "#8FB8E8",
  whatsapp: "#138043",
  white: "#FFFFFF",
} as const;

/** px. display 44-56, h1 36, h2 28, h3 22, body 17, small 14. */
export const type = { display: 52, h1: 36, h2: 28, h3: 22, body: 17, small: 14 } as const;

export const layout = {
  /** One page gutter for every band (10.5): utility strip, header, hero text, sections, footer. */
  gutterMobile: 16,
  gutterDesktop: 32,
  maxWidth: 1280,
  /** The shared two-column template: 400px label column + fluid content, one column below 1100px. */
  labelColumn: 400,
  twoColumnBreakpoint: 1100,
} as const;

export const radii = { base: 8, panel: 20 } as const;

/** Fixed widths so list columns line up across rows and languages (10.5). */
export const fixed = { chip: 128, button: 168, avatar: 72, price: 112, time: 136 } as const;

export const motion = { fast: 200, base: 300, slow: 400 } as const;
