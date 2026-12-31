export const TEMIZLIK_GUNLERI: Record<string, string> = {
  "1": "1 gün sonra",
  "3": "3 gün sonra",
  "7": "7 gün sonra",
  "14": "14 gün sonra",
  "30": "30 gün sonra",
  hic: "Hiç silme",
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
