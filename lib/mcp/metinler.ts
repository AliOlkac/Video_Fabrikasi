import type { Hedef, HedefDurumu, Marka, Video } from "../db/sema";
import type { HesapGorunum } from "../hesaplar";
import { boyutMetni } from "../boyut";
import { kisalt, METIN_SINIRI } from "../metin";
import type { GenelDurum } from "../paylasim-durumu";
import type { HedefTam, PaylasimTam } from "../paylasimlar";
import { TIKTOK_GIZLILIKLERI, YOUTUBE_GIZLILIKLERI, YOUTUBE_KATEGORILERI } from "../platformlar/secenekler";
import { PLATFORM_ADI, type HedefAyarlari, type Platform } from "../platformlar/tipler";
import { yayinBicimi } from "../platformlar/video-kurallari";
import type { VideoKullanimi } from "../videolar";
import { okunakliZaman, sureMetni } from "../zaman";

/** Kayıtların Claude'a okunur metin olarak anlatılması. Numaralar her zaman adla birlikte verilir. */

export type Ortam = { koken: string; dilim: string; simdi: Date };

export const PAYLASIM_DURUMU: Record<GenelDurum, string> = {
  taslak: "Taslak, henüz onaya gönderilmedi",
  onay_bekliyor: "Yöneticinin onayını bekliyor",
  duzeltme: "Yönetici düzeltme istedi",
  onaylandi: "Onaylandı",
  iptal: "İptal edildi",
  planlandi: "Onaylandı, saatini bekliyor",
  sirada: "Onaylandı, birazdan başlıyor",
  yayinlaniyor: "Şu anda yayınlanıyor",
  sorunlu: "Sorun var",
  senden_bekleniyor: "Son adımı yöneticide",
  yayinda: "Yayında",
};

export const HEDEF_DURUMU: Record<HedefDurumu, string> = {
  bekliyor: "Sırada",
  yayinlaniyor: "Yükleniyor",
  yayinda: "Yayında",
  gelen_kutusunda: "Taslak TikTok uygulamasının gelen kutusunda; yönetici orada tamamlayacak",
  elle_bekliyor: "Video ve metin hazır; yönetici elle paylaşacak",
  hata: "Yayınlanamadı",
  belirsiz: "Çıkıp çıkmadığı belli değil; yönetici hesaba bakıp panelden karar verecek",
  iptal: "Vazgeçildi",
};

const girintili = (metin: string, bosluk: string) => metin.replace(/\n/g, `\n${bosluk}`);

export const paylasimAdresi = (o: Ortam, id: string) => `${o.koken}/paylasimlar/${id}`;

export function hesapAdi(h: Pick<HesapGorunum, "platform" | "ad" | "kullaniciAdi">): string {
  const ek = h.kullaniciAdi && h.kullaniciAdi.replace(/^@/, "") !== h.ad ? ` ${h.kullaniciAdi}` : "";
  return `${PLATFORM_ADI[h.platform]}: ${h.ad}${ek}`;
}

function hesapYolu(h: HesapGorunum): string {
  if (h.durum === "yeniden_bagla") return "İZNİ DÜŞMÜŞ, yönetici panelden yeniden bağlamalı";
  if (h.baglantiTuru === "elle") return "elle paylaşılır: saati gelince video ve metin yöneticinin önüne konur";
  if (h.platform === "tiktok") return h.kapsamlar.includes("video.publish") ? "taslak ya da doğrudan yayın" : "TikTok uygulamasına taslak düşer, yönetici orada tamamlar";
  return "panel kendisi yayınlar";
}

export const hesapSatiri = (h: HesapGorunum) => `- ${hesapAdi(h)} (${h.id}), ${hesapYolu(h)}`;

export function videoOzeti(v: Video): string {
  const p = [
    sureMetni(v.sureSn),
    v.genislik && v.yukseklik ? `${v.genislik}x${v.yukseklik} ${v.yukseklik > v.genislik ? "dikey" : v.yukseklik === v.genislik ? "kare" : "yatay"}` : "",
    v.boyut ? boyutMetni(v.boyut) : "",
  ];
  return p.filter(Boolean).join(", ");
}

const VIDEO_DURUMU: Record<Video["durum"], string> = {
  yukleniyor: "yükleniyor, henüz kullanılamaz",
  hazir: "hazır",
  hata: "kullanılamıyor",
  temizlendi: "dosyası depodan silinmiş; yeniden paylaşmak için yeniden yüklenmeli",
};

export function videoSatiri(v: Video, o: Ortam, marka?: Marka | null, kullanim?: VideoKullanimi): string {
  const nerede = kullanim
    ? [
        kullanim.onayda && `${kullanim.onayda} hesap için onayda`,
        kullanim.planli && `${kullanim.planli} hesapta sırada`,
        kullanim.sende && `${kullanim.sende} hesapta yöneticinin elle paylaşmasını bekliyor`,
        kullanim.sorunlu && `${kullanim.sorunlu} hesapta yayınlanamadı ya da çıktığı belli değil`,
        kullanim.vazgecilen && `${kullanim.vazgecilen} hesaba gönderildikten sonra vazgeçildi, orada yayınlanmış olabilir`,
        kullanim.yayinda && `${kullanim.yayinda} hesapta yayında`,
      ]
        .filter(Boolean)
        .join(", ") || "henüz paylaşılmadı"
    : "";
  return [
    `- "${v.ad}" (${v.id}): ${VIDEO_DURUMU[v.durum]}${v.durum === "hata" && v.hata ? ` (${v.hata})` : ""}`,
    [videoOzeti(v), marka && `marka ${marka.ad}`, nerede, `eklendi: ${okunakliZaman(v.olusturuldu, o.dilim, o.simdi)}`].filter(Boolean).join("; "),
    v.notlar && `Not: ${girintili(kisalt(v.notlar, 300), "  ")}`,
  ]
    .filter(Boolean)
    .join("\n  ");
}

function ayarMetni(platform: Platform, a: HedefAyarlari): string {
  const p: (string | false | undefined)[] = [];
  if (platform === "youtube") {
    p.push(YOUTUBE_GIZLILIKLERI[a.gizlilik ?? ""], a.kategori && YOUTUBE_KATEGORILERI[a.kategori], a.cocukIcin ? "çocuklar için" : "çocuklar için değil", a.dil && `dili ${a.dil}`);
  }
  if (platform === "tiktok") p.push(a.mod === "dogrudan" ? `doğrudan yayın, ${TIKTOK_GIZLILIKLERI[a.gizlilik ?? ""] ?? "görünürlük seçilmedi"}` : undefined);
  if (platform === "instagram") p.push(a.akistaGoster === false && "yalnızca Reels sekmesinde");
  p.push(a.yapayZeka && "yapay zekâ içeriği olarak işaretli");
  return p.filter(Boolean).join(", ");
}

const istatistikMetni = (i: Hedef["istatistik"]) =>
  i
    ? [
        i.izlenme !== undefined && `${i.izlenme.toLocaleString("tr")} izlenme`,
        i.begeni !== undefined && `${i.begeni.toLocaleString("tr")} beğeni`,
        i.yorum !== undefined && `${i.yorum.toLocaleString("tr")} yorum`,
      ]
        .filter(Boolean)
        .join(", ")
    : "";

function hedefMetni(h: HedefTam, v: Video): string {
  return [
    `- ${hesapAdi(h.hesap)} (${h.hesapId}), ${yayinBicimi(h.platform, v)}: ${HEDEF_DURUMU[h.durum]}`,
    h.hata && (h.durum === "hata" || h.durum === "belirsiz") && `Neden: ${h.hata}`,
    h.hataTeknik && (h.durum === "hata" || h.durum === "belirsiz") && `Platformun yanıtı (bilgi amaçlı): ${h.hataTeknik}`,
    h.uyari && `Uyarı: ${h.uyari}`,
    h.baglanti && `Bağlantı: ${h.baglanti}`,
    istatistikMetni(h.istatistik) && `İstatistik: ${istatistikMetni(h.istatistik)}`,
    h.baslik && `Başlık: ${h.baslik}`,
    `Metin: ${h.aciklama ? girintili(h.aciklama, "    ") : "(boş)"}`,
    h.etiketler.length > 0 && `Etiketler: ${h.etiketler.join(", ")}`,
    ayarMetni(h.platform, h.ayarlar) && `Ayarlar: ${ayarMetni(h.platform, h.ayarlar)}`,
  ]
    .filter(Boolean)
    .join("\n  ");
}

export function zamanMetni(p: PaylasimTam, o: Ortam): string {
  if (p.zaman) return `${okunakliZaman(p.zaman, o.dilim, o.simdi)}${p.zaman < o.simdi && p.durum === "onay_bekliyor" ? " (GEÇMİŞTE KALDI, yeni saat gerekli)" : ""}`;
  return p.onaylandi ? `onaylandı: ${okunakliZaman(p.onaylandi, o.dilim, o.simdi)}` : "onaylanınca hemen";
}

/** Listelerde tek satırlık özet */
export function paylasimSatiri(p: PaylasimTam, o: Ortam): string {
  const hedefler = p.hedefler.map((h) => `${PLATFORM_ADI[h.platform]} (${h.hesap.ad})${h.durum === "bekliyor" ? "" : ` ${HEDEF_DURUMU[h.durum].split(";")[0]}`}`).join(", ");
  return [
    `- "${p.ad}" (${p.id}, sürüm ${p.surum}): ${PAYLASIM_DURUMU[p.genel]}; ${zamanMetni(p, o)}; ${hedefler}`,
    p.durum === "duzeltme" && p.yoneticiNotu && `Yöneticinin notu: ${girintili(p.yoneticiNotu, "    ")}`,
  ]
    .filter(Boolean)
    .join("\n  ");
}

/** Bir paylaşımın bütün ayrıntısı */
export function paylasimMetni(p: PaylasimTam, o: Ortam): string {
  return [
    `"${p.ad}" (${p.id}), sürüm ${p.surum}`,
    `Durum: ${PAYLASIM_DURUMU[p.genel]}`,
    p.yoneticiNotu && `Yöneticinin notu: ${p.yoneticiNotu}`,
    `Yayın zamanı: ${zamanMetni(p, o)}`,
    `Video: "${p.video.ad}" (${p.videoId}), ${videoOzeti(p.video)}`,
    p.marka && `Marka: ${p.marka.ad} (${p.marka.id})`,
    p.claudeNotu && `Onay ekranındaki notun: ${p.claudeNotu}`,
    `Panelde: ${paylasimAdresi(o, p.id)}`,
    "",
    "Hesaplar:",
    ...p.hedefler.map((h) => hedefMetni(h, p.video)),
  ]
    .filter((s) => typeof s === "string")
    .join("\n");
}

export function rehberMetni(m: Marka): string {
  const r = m.rehber;
  const satir = (ad: string, deger: string | string[] | undefined) => (deger?.length ? `${ad}: ${Array.isArray(deger) ? deger.join(", ") : deger}` : null);
  const satirlar = [
    satir("Tanıtım", r.tanitim),
    satir("Hedef kitle", r.hedefKitle),
    satir("Ton", r.ton),
    satir("Dil", r.dil),
    satir("Her zaman kullanılacak etiketler", r.sabitEtiketler),
    satir("Kullanılmayacak kelimeler", r.yasakliKelimeler),
    satir("Kurallar", r.kurallar),
  ].filter(Boolean);
  return satirlar.length ? satirlar.join("\n") : "Rehber henüz boş. Kullanıcıya kanalın ne anlattığını, kime seslendiğini ve sevdiği dili sor; yanıtını marka_kaydet ile sakla.";
}

/** Platformların metin sınırları, Claude'un ilk denemede tutturması için */
export function sinirMetni(platform: Platform): string {
  const s = METIN_SINIRI[platform];
  if (platform === "youtube") return `YouTube: başlık en fazla ${s.baslik} karakter, açıklama ${s.aciklama} bayt, etiketler toplam ${s.etiketToplam} karakter`;
  return `${PLATFORM_ADI[platform]}: metin etiketlerle birlikte en fazla ${s.aciklama} karakter, en fazla ${s.etiketAdedi} # etiketi`;
}
