import type { HesapGorunum } from "./hesaplar";
import { TIKTOK_GIZLILIKLERI, YOUTUBE_KATEGORILERI } from "./platformlar/secenekler";
import type { HedefAyarlari, Platform } from "./platformlar/tipler";

/** `onemli`: alışılmışın dışında bir seçim; yönetici bunu onaylamadan önce görmeli. */
export type AyarSatiri = { metin: string; onemli?: boolean };

const dilAdi = new Intl.DisplayNames("tr", { type: "language" });

/** Video bu hesapta nasıl yayınlanacak? Onay kartı önemlileri, paylaşım sayfası hepsini gösterir. */
export function ayarOzeti(h: { platform: Platform; ayarlar: HedefAyarlari; hesap: Pick<HesapGorunum, "baglantiTuru"> }): AyarSatiri[] {
  const a = h.ayarlar;
  const yapayZeka = { metin: a.yapayZeka ? "Yapay zekâ etiketi açık" : "Yapay zekâ etiketi kapalı" };
  if (h.hesap.baglantiTuru === "elle") return [{ metin: "Saati gelince sen paylaşacaksın", onemli: true }, yapayZeka];
  switch (h.platform) {
    case "youtube":
      return [
        a.gizlilik === "private"
          ? { metin: "Gizli: yalnızca sen görürsün", onemli: true }
          : a.gizlilik === "unlisted"
            ? { metin: "Liste dışı: yalnızca bağlantısı olan görür", onemli: true }
            : { metin: "Herkese açık" },
        { metin: YOUTUBE_KATEGORILERI[a.kategori ?? ""] ?? "Kategori seçilmemiş" },
        a.cocukIcin ? { metin: "Çocuklar için işaretli, yorumlar kapalı", onemli: true } : { metin: "Çocuklar için değil" },
        ...(a.dil ? [{ metin: `Dili ${dilAdi.of(a.dil) ?? a.dil}`, onemli: a.dil !== "tr" }] : []),
        yapayZeka,
      ];
    case "tiktok":
      if (a.mod !== "dogrudan") return [{ metin: "TikTok gelen kutuna taslak düşer, paylaşmayı sen bitirirsin", onemli: true }, yapayZeka];
      return [
        { metin: `Doğrudan yayınlanır, kimler görür: ${TIKTOK_GIZLILIKLERI[a.gizlilik ?? ""] ?? "seçilmemiş"}`, onemli: a.gizlilik !== "PUBLIC_TO_EVERYONE" },
        ...(a.markaIcerigi ? [{ metin: "Ücretli iş birliği olarak işaretli", onemli: true }] : []),
        ...(a.kendiMarkam ? [{ metin: "Kendi markanın tanıtımı olarak işaretli", onemli: true }] : []),
        yapayZeka,
      ];
    case "instagram":
      return [a.akistaGoster === false ? { metin: "Yalnızca Reels sekmesinde, profil akışında görünmez", onemli: true } : { metin: "Reels sekmesinde ve profil akışında" }, yapayZeka];
    case "facebook":
      return [yapayZeka];
  }
}
