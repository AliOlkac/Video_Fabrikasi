export const TEMIZLIK_GUNLERI: Record<string, string> = {
  "1": "1 gün sonra",
  "3": "3 gün sonra",
  "7": "7 gün sonra",
  "14": "14 gün sonra",
  "30": "30 gün sonra",
  hic: "Hiç silme",
};

/** Video deposunun büyüklüğü (GB). İlki Vercel'in ücretsiz planı. */
export const DEPO_BOYUTLARI: Record<string, string> = {
  "1": "1 GB (ücretsiz plan)",
  "5": "5 GB",
  "20": "20 GB",
  "50": "50 GB",
  "100": "100 GB",
  "250": "250 GB",
};

export const SAAT_DILIMLERI: readonly string[] = Intl.supportedValuesOf("timeZone");

export const DILLER: Record<string, string> = {
  tr: "Türkçe",
  en: "İngilizce",
  de: "Almanca",
  fr: "Fransızca",
  es: "İspanyolca",
  ar: "Arapça",
  az: "Azerbaycan Türkçesi",
};
