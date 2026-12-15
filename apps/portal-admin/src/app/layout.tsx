import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Noto_Sans_Telugu, Roboto } from "next/font/google";
import { Providers } from "@/admin/providers";
import { GlassBackground } from "@/admin/components/glass";
import "./globals.css";

const roboto = Roboto({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-roboto", display: "swap" });
// Only for the single italic accent word in page heroes (owner's admin spec).
const instrument = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", variable: "--font-instrument", display: "swap" });
// Telugu content fields (the website's Telugu text is edited here).
const telugu = Noto_Sans_Telugu({ subsets: ["telugu"], weight: ["400", "600"], variable: "--font-noto-telugu", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "Admin · Narayana Hospital", template: "%s · Narayana Admin" },
  description: "Staff admin panel for the Narayana Hospital website.",
  robots: { index: false, follow: false },
  icons: { icon: "/admin/logo.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a2540", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${roboto.variable} ${instrument.variable} ${telugu.variable} no-scrollbar`}>
      <body>
        <GlassBackground />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
