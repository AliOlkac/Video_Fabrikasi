import type { HedefDurumu, PaylasimDurumu } from "./db/sema";

/** Bir paylaşımın tek bakışta durumu. Karar aşaması ile hedeflerin durumundan hesaplanır. */
export type GenelDurum = PaylasimDurumu | "planlandi" | "sirada" | "yayinlaniyor" | "sorunlu" | "senden_bekleniyor" | "yayinda";

/** Bu süreden çok geciken paylaşım kendiliğinden çıkmaz; yeniden onaya düşer. */
export const EN_COK_GECIKME_MS = 6 * 60 * 60_000;

/** `hataKodu`: platform videoyu aldı ama yayına koymadı; aynı dosyayı yeniden göndermek işe yaramaz. */
export const REDDEDILDI = "reddedildi";

/**
 * Video bu hesaba daha önce gönderildi ve orada olabilir. `gitti`: bu denemede,
 * `tekrar`: yönetici ya da Claude hesabı yeniden eklemeden önceki denemede.
 */
export function izVar(adim: Record<string, unknown>): boolean {
  return adim.gitti === true || adim.tekrar === true;
}

/** Yayın baştan yapılacak; yalnızca videonun daha önce gönderildiği bilgisi kalır. */
export const bastanAdim = (adim: Record<string, unknown>): Record<string, unknown> => (izVar(adim) ? { tekrar: true } : {});

/** Sorun dosyanın kendisinde mi? Öyleyse yeniden denemek yerine düzeltilmiş dosya gerekir. */
export function dosyaSorunu(hataKodu: string | null): boolean {
  return hataKodu !== null && (/^(2207026|1363040|1363127|1363128|1363129|isleme|sure)$/.test(hataKodu) || hataKodu === REDDEDILDI || hataKodu.endsWith("_check_failed"));
}

export const GENEL_DURUM_ADI: Record<GenelDurum, string> = {
  taslak: "Taslak",
  onay_bekliyor: "Onayını bekliyor",
  duzeltme: "Düzeltme istendi",
  onaylandi: "Onaylandı",
  iptal: "İptal edildi",
  planlandi: "Planlandı",
  sirada: "Birazdan başlıyor",
  yayinlaniyor: "Yayınlanıyor",
  sorunlu: "Sorun var",
  senden_bekleniyor: "Senden bekleniyor",
  yayinda: "Yayında",
};

export const HEDEF_DURUM_ADI: Record<HedefDurumu, string> = {
  bekliyor: "Sırada",
  yayinlaniyor: "Yayınlanıyor",
  yayinda: "Yayında",
  gelen_kutusunda: "TikTok gelen kutunda",
  elle_bekliyor: "Paylaşmanı bekliyor",
  hata: "Yayınlanamadı",
  belirsiz: "Kontrol et",
  iptal: "Vazgeçildi",
};

export function genelDurum(p: { durum: PaylasimDurumu; zaman: Date | null }, hedefler: readonly { durum: HedefDurumu }[], simdi = new Date()): GenelDurum {
  if (p.durum !== "onaylandi") return p.durum;
  const d = new Set(hedefler.map((h) => h.durum));
  d.delete("iptal");
  if (d.size === 0) return "iptal";
  if (d.has("yayinlaniyor")) return "yayinlaniyor";
  if (d.has("hata") || d.has("belirsiz")) return "sorunlu";
  if (d.has("bekliyor")) return p.zaman && p.zaman > simdi ? "planlandi" : "sirada";
  if (d.has("elle_bekliyor") || d.has("gelen_kutusunda")) return "senden_bekleniyor";
  return "yayinda";
}
