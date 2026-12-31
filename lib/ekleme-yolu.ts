import type { UygulamaDurumu } from "./uygulamalar";
import { uygulamasi, type Platform, type UygulamaPlatformu } from "./platformlar/tipler";

export type EklemeYolu = {
  href: string;
  /** Platformun izin ekranına gider; panel içi geçiş değil, tam sayfa yönlenmesi gerekir. */
  disari: boolean;
  metin: string;
};

/** Bu platformda yeni hesap eklemenin en kısa yolu. */
export function eklemeYolu(platform: Platform, uygulamalar: Record<UygulamaPlatformu, UygulamaDurumu>, markaId?: string | null): EklemeYolu {
  const u = uygulamalar[uygulamasi(platform)];
  const ek = markaId ? `marka=${encodeURIComponent(markaId)}` : "";
  const soru = ek && `?${ek}`;
  const ve = ek && `&${ek}`;
  switch (platform) {
    case "youtube":
      return u.kurulu ? { href: `/baglan/youtube${soru}`, disari: true, metin: "Google hesabınla izin ver" } : { href: "/kurulum/youtube", disari: false, metin: "Önce bir kerelik kurulum" };
    case "tiktok":
      return u.kurulu
        ? { href: `/baglan/tiktok${soru}`, disari: true, metin: "TikTok'ta izin ver" }
        : { href: `/hesaplar/elle?platform=tiktok${ve}`, disari: false, metin: "Kullanıcı adını yazman yeter" };
    default:
      return u.kurulu && u.jetonVar
        ? { href: `/hesaplar/sec?platform=${platform}${ve}`, disari: false, metin: "Listeden seç" }
        : { href: "/kurulum/meta", disari: false, metin: "Önce bir kerelik kurulum" };
  }
}
