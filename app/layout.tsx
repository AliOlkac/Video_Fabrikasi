import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Geologica (OFL): Türkçe harflerin bir kısmı ikinci dosyada durduğu için ikisi birden yüklenir.
const latin = localFont({
  src: "./yazi-tipi/geologica-latin.woff2",
  variable: "--yazi-latin",
  weight: "200 900",
  display: "swap",
  declarations: [{ prop: "unicode-range", value: "U+20-7E, U+A0-FF, U+131, U+2BC, U+2C6, U+2DA, U+2DC, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2039-203A, U+20AC, U+2122, U+2212" }],
});
const genis = localFont({
  src: "./yazi-tipi/geologica-latin-ext.woff2",
  variable: "--yazi-genis",
  weight: "200 900",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+100-130, U+132-148, U+14A-151, U+154-17E, U+1E6-1E7, U+1E9E, U+20A6-20BD" }],
});

export const metadata: Metadata = {
  title: { default: "Video Fabrikası", template: "%s · Video Fabrikası" },
  description: "Videoların YouTube, TikTok, Instagram ve Facebook'ta yayınlandığı masa.",
  applicationName: "Video Fabrikası",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Video Fabrikası", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eff1f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1216" },
  ],
};

export default function KokDuzen({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={`${latin.variable} ${genis.variable}`}>
      <body>{children}</body>
    </html>
  );
}
