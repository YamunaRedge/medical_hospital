/**
 * Admin glass design tokens (owner's admin spec, 2026-11-16). Light theme only. Every colour, radius,
 * shadow and blur the admin uses comes from here (CSS custom properties in globals.css mirror them).
 * Rules: dense data (tables, forms, editors, long lists) sits on SolidPanel, never on blurred glass;
 * at most about 6 blurred elements on screen; glass falls back to solid white (globals.css) when
 * backdrop-filter is unsupported, reduced transparency is requested, or the screen is under 768 px.
 */
import { createTheme } from "@mui/material/styles";
import type {} from "@mui/x-data-grid/themeAugmentation";

export const brand = {
  navy: "#023f75",
  navyDeep: "#0a2540",
  navyMid: "#0d3a66",
  red: "#c31121",
  redBright: "#e5362f",
  accent: "#ffb9a0", // the italic accent word in page heroes
  ink: "#0a2540",
  muted: "#4a5d75", // 7:1 on white, 5.6:1 on the page gradient
  line: "rgba(2,63,117,.08)",
} as const;

export const glass = {
  pageBackground: "linear-gradient(135deg,#d9eef0 0%,#e6eef8 45%,#fbeee5 100%)",
  glows: {
    teal: "rgba(63,170,190,.45)",
    peach: "rgba(255,190,160,.55)",
    blue: "rgba(90,140,220,.32)",
  },
  panel: {
    background: "linear-gradient(160deg,rgba(255,255,255,.72),rgba(255,255,255,.42))",
    blur: "blur(22px) saturate(1.4)",
    border: "1px solid rgba(255,255,255,.85)",
    shadow: "0 10px 30px rgba(2,63,117,.08), inset 0 1px 0 rgba(255,255,255,.9)",
    fallback: "rgba(255,255,255,.92)",
  },
  solid: { background: "#fff", border: "1px solid rgba(2,63,117,.08)" },
  hero: "linear-gradient(135deg,#0a2540,#0d3a66)",
  sidebar: "linear-gradient(180deg,rgba(9,34,60,.9),rgba(2,63,117,.82) 62%,rgba(150,40,40,.7))",
  primaryButton: { background: "linear-gradient(180deg,#e5362f,#c31121)", shadow: "0 8px 18px rgba(195,17,33,.35)" },
  radius: { panel: 26, hero: 28, pill: 999, control: 14 },
  sidebarWidth: { collapsed: 76, expanded: 262 },
  gutter: 16,
} as const;

/** MUI theme: DataGrid and DatePickers follow the glass tokens instead of default Material looks. */
export const muiTheme = createTheme({
  palette: {
    mode: "light",
    primary: { main: brand.navy, dark: brand.navyDeep, contrastText: "#fff" },
    secondary: { main: brand.red, contrastText: "#fff" },
    error: { main: brand.red },
    text: { primary: brand.ink, secondary: brand.muted },
    divider: brand.line,
    // A real colour: MUI (the DataGrid) derives shades from it, and "transparent" cannot be (MUI error #9).
    // The page's gradient comes from globals.css, not from this value.
    background: { default: "#f6f9fc", paper: "#fff" },
  },
  shape: { borderRadius: glass.radius.control },
  typography: { fontFamily: "var(--font-roboto), Roboto, system-ui, sans-serif", fontSize: 14, button: { textTransform: "none", fontWeight: 600 } },
  components: {
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" }, rounded: { borderRadius: 20 } } },
    MuiPopover: { styleOverrides: { paper: { borderRadius: 18, boxShadow: "0 18px 40px rgba(2,63,117,.16)", border: glass.solid.border } } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: glass.radius.control, background: "#fff", "& fieldset": { borderColor: "rgba(2,63,117,.18)" } },
      },
    },
    MuiButton: { styleOverrides: { root: { borderRadius: glass.radius.pill, minHeight: 40 } } },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
    MuiDataGrid: {
      styleOverrides: {
        root: { border: "none", fontSize: 14, "--DataGrid-rowBorderColor": brand.line, "--DataGrid-containerBackground": "#f6f9fc" },
        columnHeaders: { borderBottom: `1px solid ${brand.line}` },
        columnHeaderTitle: { fontWeight: 700, color: brand.ink },
        cell: { "&:focus, &:focus-within": { outline: `2px solid ${brand.navy}`, outlineOffset: -2 } },
        footerContainer: { borderTop: `1px solid ${brand.line}` },
      },
    },
  },
});
