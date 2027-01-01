import { boyutMetni, MB } from "../boyut";
import type { Hesap, Video } from "../db/sema";
import type { Sorun } from "../metin";
import type { Platform } from "./tipler";

/** Platformların video dosyası için koyduğu sınırlar. Yayından önce burada yakalanır. */

type VideoOzeti = Pick<Video, "sureSn" | "genislik" | "yukseklik" | "boyut">;
type HesapOzeti = Pick<Hesap, "baglantiTuru" | "bilgi">;

export function dikeyMi(v: Pick<Video, "genislik" | "yukseklik">): boolean {
  return Boolean(v.genislik && v.yukseklik && v.yukseklik >= v.genislik);
}

/** Dikey, 9:16 ve en az 540x960: Facebook'un Reels için istediği ekran. */
export function facebookReelsOlurMu(v: Pick<Video, "genislik" | "yukseklik" | "sureSn">): boolean {
  if (!v.genislik || !v.yukseklik || !v.sureSn) return false;
  const oran = v.genislik / v.yukseklik;
  return oran >= 0.55 && oran <= 0.57 && v.genislik >= 540 && v.yukseklik >= 960 && v.sureSn >= 3 && v.sureSn <= 90;
}

/** Videonun o platformda hangi biçimde çıkacağı. */
export function yayinBicimi(platform: Platform, v: Pick<Video, "genislik" | "yukseklik" | "sureSn">): string {
  if (platform === "youtube") return dikeyMi(v) && (v.sureSn ?? Infinity) <= 180 ? "Shorts" : "Video";
  if (platform === "instagram") return "Reels";
  if (platform === "facebook") return facebookReelsOlurMu(v) ? "Reels" : "Video";
  return "Video";
}

export function videoSorunlari(platform: Platform, v: VideoOzeti, hesap?: HesapOzeti): Sorun[] {
  const sorunlar: Sorun[] = [];
  const hata = (mesaj: string) => sorunlar.push({ tur: hesap?.baglantiTuru === "elle" ? "uyari" : "hata", mesaj });
  const uyari = (mesaj: string) => sorunlar.push({ tur: "uyari", mesaj });
  const sure = v.sureSn;
  if (!sure) uyari("Videonun süresi okunamadı; platform kabul etmeyebilir.");

  if (platform === "youtube" && sure && sure > 15 * 60) {
    if (hesap?.bilgi.uzunVideo === "allowed") return sorunlar;
    hata("Bu kanal 15 dakikadan uzun video yükleyemiyor. youtube.com/verify adresinden telefonu doğrulayıp kanalı yeniden bağla.");
  }
  if (platform === "tiktok") {
    if (sure && sure < 3) hata("TikTok için video en az 3 saniye olmalı.");
    if (sure && sure > 600) hata("TikTok en fazla 10 dakikalık video kabul ediyor.");
    if (v.genislik && v.yukseklik && Math.min(v.genislik, v.yukseklik) < 360) hata("TikTok için video en az 360 piksel olmalı.");
    if (v.genislik && !dikeyMi(v)) uyari("Video yatay; TikTok'ta küçük görünür.");
  }
  if (platform === "instagram") {
    if (sure && sure < 3) hata("Instagram Reels için video en az 3 saniye olmalı.");
    if (sure && sure > 900) hata("Instagram Reels en fazla 15 dakika olabilir.");
    if (v.boyut && v.boyut > 300 * MB) hata(`Instagram en fazla 300 MB kabul ediyor, bu dosya ${boyutMetni(v.boyut)}.`);
    if (v.genislik && v.genislik > 1920) hata("Instagram için video genişliği en fazla 1920 piksel olabilir. 4K yerine 1080p olarak dışa aktar.");
    if (v.genislik && !dikeyMi(v)) uyari("Video yatay; Reels'te üstte ve altta boşluk kalır.");
  }
  return sorunlar;
}
