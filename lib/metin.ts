import type { Platform } from "./platformlar/tipler";

/**
 * Platformların metin sınırları ve metnin son hâli. Hem Claude'un araçları hem
 * paneldeki düzenleme ekranı aynı kuralları buradan okur.
 */

export type Metinler = { baslik: string; aciklama: string; etiketler: string[] };
/** `alan`: sorunun hangi yazı alanına ait olduğu; formda o alanın altında gösterilir. */
export type Sorun = { tur: "hata" | "uyari"; mesaj: string; alan?: "baslik" | "aciklama" | "etiketler" };

export const METIN_SINIRI = {
  youtube: { baslik: 100, aciklama: 5000, etiketToplam: 500, etiketAdedi: 60 },
  tiktok: { baslik: 0, aciklama: 2200, etiketToplam: 0, etiketAdedi: 5 },
  instagram: { baslik: 0, aciklama: 2200, etiketToplam: 0, etiketAdedi: 5 },
  facebook: { baslik: 0, aciklama: 5000, etiketToplam: 0, etiketAdedi: 30 },
} as const satisfies Record<Platform, { baslik: number; aciklama: number; etiketToplam: number; etiketAdedi: number }>;

const BAHSETME_SINIRI = 20;
const HASHTAG = /#[\p{L}\p{N}_]+/gu;
const kucuk = (s: string) => s.toLocaleLowerCase("tr");
const bayt = (s: string) => new TextEncoder().encode(s).byteLength;

/** Ekranda görünmeyen ya da yazının yönünü değiştiren karakterler: onaylanan metinle yayınlanan metin farklı görünmesin. */
const GORUNMEZ = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\uFFF9-\uFFFB]/g;

/** Metni harfin ya da emojinin ortasından bölmeden kısaltır. */
export function kisalt(metin: string, enCok: number): string {
  if (metin.length <= enCok) return metin;
  let son = 0;
  for (const { index, segment } of new Intl.Segmenter("tr").segment(metin)) {
    if (index + segment.length >= enCok) break;
    son = index + segment.length;
  }
  return `${metin.slice(0, son).trimEnd()}…`;
}

export function hashtagler(metin: string): string[] {
  return metin.match(HASHTAG) ?? [];
}

/** Tek kutuya yazılan etiketleri ayırır: YouTube'da virgülle, diğerlerinde boşlukla ya da virgülle. */
export function etiketleriAyir(platform: Platform, yazi: string): string[] {
  return etiketleriDuzenle(platform, yazi.split(platform === "youtube" ? "," : /[,\s]+/));
}

/**
 * Listedeki her öğe bir etikettir. YouTube etiketleri aramada kullanılan sözcük
 * gruplarıdır, boşluk içerebilir; diğer platformlarda metnin sonuna #etiket olarak
 * eklenir, bu yüzden sözcükler birleşir: "çizgi film" → #çizgifilm.
 */
export function etiketleriDuzenle(platform: Platform, etiketler: readonly string[]): string[] {
  const gorulen = new Set<string>();
  const sonuc: string[] = [];
  for (const ham of etiketler) {
    for (const parca of ham.split(/,|\s(?=#)/)) {
      const temiz =
        platform === "youtube"
          ? parca
              .replace(/[<>"#]/g, "")
              .replace(/\s+/g, " ")
              .trim()
          : parca.replace(/[^\p{L}\p{N}_]/gu, "");
      if (!temiz || gorulen.has(kucuk(temiz))) continue;
      gorulen.add(kucuk(temiz));
      sonuc.push(temiz);
    }
  }
  return sonuc;
}

/** YouTube'un etiket hesabı: ayraçlar ve boşluklu etiketlerin tırnakları da sayılır. */
export function youtubeEtiketUzunlugu(etiketler: readonly string[]): number {
  return etiketler.reduce((t, e) => t + e.length + (e.includes(" ") ? 2 : 0), 0) + Math.max(0, etiketler.length - 1);
}

export function metniDuzenle(platform: Platform, m: Metinler): Metinler {
  const temiz = (s: string) => {
    const duz = s
      .replace(/\r\n?/g, "\n")
      .replace(GORUNMEZ, "")
      .replace(/[^\S\n]+\n/g, "\n")
      // Boş satırlarla aşağı itilen yazı gözden kaçar; üç satır aralık yeter.
      .replace(/\n{4,}/g, "\n\n\n")
      .trim();
    // YouTube başlık ve açıklamada < > işaretlerini kabul etmez.
    return platform === "youtube" ? duz.replace(/[<>]/g, "") : duz;
  };
  return {
    baslik: platform === "youtube" ? temiz(m.baslik).replace(/\s+/g, " ") : "",
    aciklama: temiz(m.aciklama),
    etiketler: etiketleriDuzenle(platform, m.etiketler),
  };
}

/** Platformda görünecek metnin tamamı. */
export function tamMetin(platform: Platform, m: Metinler): string {
  if (platform === "youtube") return m.aciklama;
  const yazili = new Set(hashtagler(m.aciklama).map((h) => kucuk(h.slice(1))));
  const eklenecek = m.etiketler.filter((e) => !yazili.has(kucuk(e))).map((e) => `#${e}`);
  return [m.aciklama, eklenecek.join(" ")].filter(Boolean).join("\n\n");
}

export function metinSorunlari(platform: Platform, m: Metinler): Sorun[] {
  const s = METIN_SINIRI[platform];
  const sorunlar: Sorun[] = [];
  const hata = (alan: Sorun["alan"], mesaj: string) => sorunlar.push({ tur: "hata", mesaj, alan });
  const uyari = (alan: Sorun["alan"], mesaj: string) => sorunlar.push({ tur: "uyari", mesaj, alan });
  const metin = tamMetin(platform, m);

  if (platform === "youtube") {
    if (!m.baslik) hata("baslik", "YouTube için başlık gerekli.");
    if (m.baslik.length > s.baslik) hata("baslik", `Başlık en fazla ${s.baslik} karakter olabilir, şu an ${m.baslik.length}.`);
    else if (m.baslik.length > 70) uyari("baslik", "Başlık uzun; telefonlarda sonu kesilir. İlk 40 karakterde asıl konuyu söyle.");
    const b = bayt(metin);
    if (b > s.aciklama) hata("aciklama", `Açıklama çok uzun: ${b} bayt. YouTube en fazla ${s.aciklama} kabul ediyor (Türkçe harfler 2 sayılır).`);
    const e = youtubeEtiketUzunlugu(m.etiketler);
    if (e > s.etiketToplam) hata("etiketler", `YouTube etiketleri toplam ${s.etiketToplam} karakteri aşıyor, şu an ${e}.`);
    if (hashtagler(metin).length > s.etiketAdedi) hata("aciklama", `Açıklamada ${s.etiketAdedi} taneden fazla # etiketi var; YouTube hepsini yok sayar.`);
    return sorunlar;
  }

  if (metin.length > s.aciklama) {
    hata("aciklama", `Metin etiketlerle birlikte en fazla ${s.aciklama} karakter olabilir, şu an ${metin.length}.`);
  }
  const adet = new Set(hashtagler(metin).map(kucuk)).size;
  if (adet > s.etiketAdedi) hata("etiketler", `En fazla ${s.etiketAdedi} # etiketi kullanılabilir, şu an ${adet} tane var.`);
  if (platform === "instagram") {
    const bahsetme = metin.match(/(^|[^\p{L}\p{N}_.])@[\p{L}\p{N}_.]+/gu)?.length ?? 0;
    if (bahsetme > BAHSETME_SINIRI) hata("aciklama", `En fazla ${BAHSETME_SINIRI} kişiden bahsedilebilir, şu an ${bahsetme}.`);
  }
  if (platform === "facebook" && adet > 5) uyari("etiketler", "Facebook'ta 5'ten fazla etiket erişimi düşürebilir.");
  if (!metin) uyari("aciklama", "Metin boş; video açıklamasız paylaşılacak.");
  return sorunlar;
}
