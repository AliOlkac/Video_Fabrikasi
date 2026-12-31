import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const gelistirme = process.env.NODE_ENV === "development";
/** Yalnızca testlerde dolu: Vercel Blob'un yerine geçen sahte depo sunucusu. */
const testDeposu = process.env.NEXT_PUBLIC_VERCEL_BLOB_API_URL ? new URL(process.env.NEXT_PUBLIC_VERCEL_BLOB_API_URL).origin : "";
const DEPO = `https://*.public.blob.vercel-storage.com ${testDeposu}`;

/** Tarayıcıya hangi kaynaklara izin verildiğini söyler; araya giren kod çalışamaz. */
function icerikKurali(formHedefi: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${gelistirme ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https: ${testDeposu}`,
    `media-src 'self' blob: ${DEPO}`,
    "font-src 'self'",
    `connect-src 'self' https://vercel.com ${DEPO}`,
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    `form-action ${formHedefi}`,
  ]
    .map((k) => k.trim().replace(/\s+/g, " "))
    .join("; ");
}

const ayarlar: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    root: import.meta.dirname,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  experimental: {
    // Kapak resmi sunucuya bu yolla gelir; videolar doğrudan depoya gider.
    serverActions: { bodySizeLimit: "4mb" },
  },
  async headers() {
    return [
      {
        source: "/:yol*",
        headers: [
          { key: "Content-Security-Policy", value: icerikKurali("'self'") },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
      {
        // Claude'a izin verilince form, Claude'un kendi adresine yönlenir.
        source: "/oauth/yetkilendir",
        headers: [{ key: "Content-Security-Policy", value: icerikKurali("'self' https: http://localhost:* http://127.0.0.1:*") }],
      },
    ];
  },
  async rewrites() {
    // TikTok adres sahipliğini kök dizindeki bir dosyayla doğrular.
    return [{ source: "/tiktok:kod([A-Za-z0-9]+).txt", destination: "/api/tiktok-dogrulama?kod=:kod" }];
  },
};

export default withWorkflow(ayarlar);
