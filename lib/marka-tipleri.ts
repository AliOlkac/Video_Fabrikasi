import type { HedefAyarlari, Platform } from "./platformlar/tipler";

/** Claude'un metin yazmadan önce okuduğu marka rehberi. */
export type MarkaRehberi = {
  /** Kanalın ne anlattığı, kime seslendiği */
  tanitim?: string;
  hedefKitle?: string;
  ton?: string;
  dil?: string;
  sabitEtiketler?: string[];
  yasakliKelimeler?: string[];
  /** Başlık ve açıklama yazarken uyulacak ek kurallar */
  kurallar?: string;
};

/** Yeni paylaşımda Claude ayrıca belirtmezse kullanılacak seçimler. */
export type MarkaVarsayilanlari = Partial<Record<Platform, HedefAyarlari>>;

export const MARKA_RENKLERI = [
  { kod: "#ff6b3d", ad: "Turuncu" },
  { kod: "#3fa7ff", ad: "Mavi" },
  { kod: "#ff5d8f", ad: "Pembe" },
  { kod: "#35c9a5", ad: "Yeşil" },
  { kod: "#a27bff", ad: "Mor" },
  { kod: "#ffc629", ad: "Sarı" },
  { kod: "#e5484d", ad: "Kırmızı" },
  { kod: "#7d8a99", ad: "Gri" },
] as const;

export function renkGecerliMi(renk: string): boolean {
  return MARKA_RENKLERI.some((r) => r.kod === renk);
}
