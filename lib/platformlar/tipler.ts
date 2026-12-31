/** Yayın yapılabilen yerler. */
export const PLATFORMLAR = ["youtube", "tiktok", "instagram", "facebook"] as const;
export type Platform = (typeof PLATFORMLAR)[number];

/**
 * Geliştirici uygulaması açılan yerler. Instagram ve Facebook tek bir Meta
 * uygulamasıyla çalışır, bu yüzden üç kurulum vardır.
 */
export const UYGULAMA_PLATFORMLARI = ["youtube", "tiktok", "meta"] as const;
export type UygulamaPlatformu = (typeof UYGULAMA_PLATFORMLARI)[number];

export function platformMu(deger: unknown): deger is Platform {
  return typeof deger === "string" && (PLATFORMLAR as readonly string[]).includes(deger);
}

export function uygulamaPlatformuMu(deger: unknown): deger is UygulamaPlatformu {
  return typeof deger === "string" && (UYGULAMA_PLATFORMLARI as readonly string[]).includes(deger);
}

export function uygulamasi(platform: Platform): UygulamaPlatformu {
  return platform === "instagram" || platform === "facebook" ? "meta" : platform;
}

/** Seçim listesinde hesabı ayırt eden metin */
export function adayAnahtari(a: { platform: Platform; hariciKimlik: string }): string {
  return `${a.platform}:${a.hariciKimlik}`;
}

export const PLATFORM_ADI: Record<Platform, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  facebook: "Facebook",
};

/** Cümle içinde: "TikTok'ta yayınlandı" */
export const PLATFORMDA: Record<Platform, string> = { youtube: "YouTube'da", tiktok: "TikTok'ta", instagram: "Instagram'da", facebook: "Facebook'ta" };

export const UYGULAMA_ADI: Record<UygulamaPlatformu, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  meta: "Instagram ve Facebook",
};

/** Bir hedefin platforma özel seçimleri. Yalnızca ilgili platformun alanları dolar. */
export type HedefAyarlari = {
  // YouTube
  gizlilik?: string;
  kategori?: string;
  cocukIcin?: boolean;
  // TikTok
  mod?: "taslak" | "dogrudan";
  yorum?: boolean;
  duet?: boolean;
  dikis?: boolean;
  markaIcerigi?: boolean;
  kendiMarkam?: boolean;
  // Instagram
  akistaGoster?: boolean;
  // Hepsi
  yapayZeka?: boolean;
  /** Metnin ve konuşmanın dili, örneğin "tr" */
  dil?: string;
};
