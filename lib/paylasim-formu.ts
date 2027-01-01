import "server-only";
import { ayarOku } from "./ayarlar";
import type { Video } from "./db/sema";
import { hesaplariGetir } from "./hesaplar";
import { markalariGetir } from "./markalar";
import { etiketleriDuzenle, METIN_SINIRI } from "./metin";
import { izVar } from "./paylasim-durumu";
import { paylasimlariGetir, varsayilanAyarlar, type PaylasimTam } from "./paylasimlar";
import type { HedefAyarlari, Platform } from "./platformlar/tipler";
import { cumledeZaman, gunBasi, okunakliZaman, yerelGirdi } from "./zaman";

export type FormHesabi = {
  id: string;
  platform: Platform;
  ad: string;
  kullaniciAdi: string | null;
  markaId: string | null;
  elle: boolean;
  /** Seçilemiyorsa nedeni */
  engel: string | null;
  /** Bu video bu hesapta daha önce kullanıldıysa */
  onceki: string | null;
  dogrudanOlur: boolean;
  /** Videonun bu hesaba uygunluğunu denetlemek için */
  bilgi: Record<string, unknown>;
};

export type HedefTaslagi = { baslik: string; aciklama: string; etiketler: string; ayarlar: HedefAyarlari };

export type FormBilgisi = {
  id?: string;
  surum?: number;
  /** Dosyası düzeltilen paylaşımın, yerini bu paylaşıma bırakacak hedefi */
  yerine?: string;
  durum: "yeni" | PaylasimTam["durum"];
  video: Pick<Video, "id" | "ad" | "dosyaUrl" | "kapakUrl" | "sureSn" | "genislik" | "yukseklik" | "boyut" | "durum">;
  hesaplar: FormHesabi[];
  markalar: { id: string; ad: string; renk: string }[];
  /** Yayınlandığı için artık değişmeyen hesaplar */
  kapanan: { id: string; platform: Platform; ad: string; kullaniciAdi: string | null }[];
  secili: string[];
  metinler: Record<string, HedefTaslagi>;
  zaman: string;
  enErken: string;
  enGec: string;
  hizliSaatler: { ad: string; deger: string }[];
  yapayZeka: boolean;
};

const GUN = 86_400_000;

/** Etiketler tek satırda yazılır: YouTube'da virgülle, diğerlerinde # ile. */
function etiketMetni(platform: Platform, etiketler: string[]): string {
  return platform === "youtube" ? etiketler.join(", ") : etiketler.map((e) => `#${e}`).join(" ");
}

/** `kopya`: metinleri alınacak eski paylaşım (düzeltilmiş dosyayla yeniden hazırlanırken). */
export async function formBilgisi(s: { video: Video; paylasim?: PaylasimTam; kopya?: PaylasimTam; markaId?: string; hesapId?: string }): Promise<FormBilgisi> {
  const { video, paylasim: p } = s;
  const yerine = s.kopya?.hedefler.find((h) => h.hesapId === s.hesapId && h.durum === "hata")?.id;
  const [hesaplar, markalar, dilim, digerleri] = await Promise.all([hesaplariGetir(), markalariGetir(), ayarOku("saatDilimi"), paylasimlariGetir({ videoId: video.id, sinir: 50 })]);
  const simdi = new Date();
  const acik = p?.hedefler.filter((h) => h.durum === "bekliyor" || h.durum === "hata") ?? [];
  const kapanan = p?.hedefler.filter((h) => !acik.includes(h) && h.durum !== "iptal") ?? [];

  const onceki = new Map<string, string>();
  for (const x of digerleri) {
    for (const h of x.hedefler) {
      if (h.durum === "iptal") {
        // Vazgeçilmiş ama video platforma gitmiş. Sunucu da bunu sorar; yönetici görüp bilerek seçsin.
        if (izVar(h.adim) && !onceki.has(h.hesapId)) onceki.set(h.hesapId, "Bu video buraya gönderildi, yayınlanmış olabilir");
        continue;
      }
      if (x.id === p?.id || x.durum === "iptal") continue;
      onceki.set(h.hesapId, h.durum === "yayinda" ? `Bu video burada yayınlandı${h.bitti ? ` (${cumledeZaman(h.bitti, dilim, simdi)})` : ""}` : "Bu videonun burada bekleyen bir paylaşımı var");
    }
  }

  const secilebilir = hesaplar.filter((h) => !kapanan.some((k) => k.hesapId === h.id));
  const metinler: Record<string, HedefTaslagi> = {};
  for (const h of secilebilir) {
    const marka = markalar.find((m) => m.id === h.markaId);
    const eski = acik.find((x) => x.hesapId === h.id) ?? s.kopya?.hedefler.find((x) => x.hesapId === h.id);
    const sabit = etiketleriDuzenle(h.platform, marka?.rehber.sabitEtiketler ?? []).slice(0, METIN_SINIRI[h.platform].etiketAdedi);
    metinler[h.id] = {
      baslik: eski?.baslik ?? (h.platform === "youtube" ? video.ad : ""),
      aciklama: eski?.aciklama ?? "",
      etiketler: etiketMetni(h.platform, eski?.etiketler ?? sabit),
      ayarlar: eski?.ayarlar ?? varsayilanAyarlar(h, marka),
    };
  }

  // Yeni paylaşımda videonun markasındaki hesaplar seçili gelir.
  const markaId = s.markaId ?? video.markaId;
  const secili = p
    ? acik.map((h) => h.hesapId)
    : secilebilir.filter((h) => h.durum === "bagli" && !onceki.has(h.id) && (s.hesapId ? h.id === s.hesapId : markaId ? h.markaId === markaId : false)).map((h) => h.id);

  const bugun = gunBasi(simdi, dilim);
  const hizli = [new Date(bugun.getTime() + 19.5 * 3_600_000), new Date(bugun.getTime() + GUN + 12.5 * 3_600_000), new Date(bugun.getTime() + GUN + 19.5 * 3_600_000)]
    .filter((d) => d.getTime() > simdi.getTime() + 10 * 60_000)
    .map((d) => ({ ad: okunakliZaman(d, dilim, simdi), deger: yerelGirdi(d, dilim) }));

  return {
    id: p?.id,
    surum: p?.surum,
    durum: p?.durum ?? "yeni",
    video: {
      id: video.id,
      ad: video.ad,
      dosyaUrl: video.dosyaUrl,
      kapakUrl: video.kapakUrl,
      sureSn: video.sureSn,
      genislik: video.genislik,
      yukseklik: video.yukseklik,
      boyut: video.boyut,
      durum: video.durum,
    },
    hesaplar: secilebilir.map((h) => ({
      id: h.id,
      platform: h.platform,
      ad: h.ad,
      kullaniciAdi: h.kullaniciAdi,
      markaId: h.markaId,
      elle: h.baglantiTuru === "elle",
      engel: h.durum === "bagli" ? null : "Önce yeniden bağlanmalı",
      onceki: onceki.get(h.id) ?? null,
      dogrudanOlur: h.baglantiTuru === "api" && h.platform === "tiktok" && h.kapsamlar.includes("video.publish"),
      bilgi: { uzunVideo: h.bilgi.uzunVideo },
    })),
    markalar: markalar.map((m) => ({ id: m.id, ad: m.ad, renk: m.renk })),
    kapanan: kapanan.map((h) => ({ id: h.id, platform: h.platform, ad: h.hesap.ad, kullaniciAdi: h.hesap.kullaniciAdi })),
    secili,
    metinler,
    zaman: p?.zaman ? yerelGirdi(p.zaman, dilim) : "",
    enErken: yerelGirdi(simdi, dilim),
    enGec: yerelGirdi(new Date(simdi.getTime() + 365 * GUN), dilim),
    hizliSaatler: hizli,
    yerine,
    yapayZeka: (acik.length ? acik.map((h) => h.ayarlar) : secili.map((id) => metinler[id]!.ayarlar)).some((a) => a.yapayZeka === true),
  };
}
