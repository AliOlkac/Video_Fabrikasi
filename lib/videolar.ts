import { and, count, desc, eq, gt, ilike, inArray, isNotNull, lt, notExists, or, sql } from "drizzle-orm";
import { pipeline, Readable, Transform } from "node:stream";
import { sema, veritabani } from "./db/baglanti";
import type { HedefDurumu, Video, VideoDurumu } from "./db/sema";
import { dosyaBilgisi, dosyaSil, dosyaYaz, EN_BUYUK_KAPAK, EN_BUYUK_VIDEO, KAPAK_TURLERI, kapakYolu, MB, parcaOku, VIDEO_TURLERI, videoYolu } from "./depo";
import { AdresReddedildi, guvenliGet } from "./guvenlik/guvenli-indir";
import { hataMetni, IsKurali } from "./hata";
import { yeniKimlik } from "./kimlik";
import { Mp4Degil, mp4Bilgisi } from "./mp4";
import { olayYaz, type Kim } from "./olay";

/**
 * Videoların yaşam döngüsü: önce yer açılır (`yukleniyor`), dosya doğrudan depoya
 * gider, sonra dosya okunup denetlenir (`hazir`). Yayından bir süre sonra dosya
 * silinir (`temizlendi`), kayıt ve kapak kalır.
 */

/** Bu durumlardaki hedefler videonun dosyasına hâlâ ihtiyaç duyar. */
const BITMEMIS: HedefDurumu[] = ["bekliyor", "yayinlaniyor", "gelen_kutusunda", "elle_bekliyor", "hata", "belirsiz"];

export async function videoGetir(id: string): Promise<Video | null> {
  const db = await veritabani();
  const [v] = await db.select().from(sema.videolar).where(eq(sema.videolar.id, id)).limit(1);
  return v ?? null;
}

export async function videolariGetir(s: { ara?: string; markaId?: string; durumlar?: VideoDurumu[]; sinir?: number; atla?: number }): Promise<{ videolar: Video[]; toplam: number }> {
  const db = await veritabani();
  const ara = s.ara?.trim().replace(/[\\%_]/g, "\\$&");
  const kosul = and(
    ara ? or(ilike(sema.videolar.ad, `%${ara}%`), ilike(sema.videolar.notlar, `%${ara}%`)) : undefined,
    s.markaId ? eq(sema.videolar.markaId, s.markaId) : undefined,
    s.durumlar?.length ? inArray(sema.videolar.durum, s.durumlar) : undefined,
  );
  const [videolar, [adet]] = await Promise.all([
    db
      .select()
      .from(sema.videolar)
      .where(kosul)
      .orderBy(desc(sema.videolar.olusturuldu))
      .limit(s.sinir ?? 24)
      .offset(s.atla ?? 0),
    db.select({ sayi: count() }).from(sema.videolar).where(kosul),
  ]);
  return { videolar, toplam: adet?.sayi ?? 0 };
}

export type VideoKullanimi = { onayda: number; planli: number; yayinda: number };

/** Videoların kaç paylaşımda, hangi durumda olduğu; liste sayfasındaki etiketler için. */
export async function videoKullanimlari(idler: string[]): Promise<Record<string, VideoKullanimi>> {
  const sonuc: Record<string, VideoKullanimi> = {};
  if (idler.length === 0) return sonuc;
  const db = await veritabani();
  const p = sema.paylasimlar;
  const h = sema.hedefler;
  const satirlar = await db
    .select({ videoId: p.videoId, durum: p.durum, hedef: h.durum, sayi: count() })
    .from(p)
    .innerJoin(h, eq(h.paylasimId, p.id))
    .where(inArray(p.videoId, idler))
    .groupBy(p.videoId, p.durum, h.durum);
  for (const s of satirlar) {
    const k = (sonuc[s.videoId] ??= { onayda: 0, planli: 0, yayinda: 0 });
    if (s.hedef === "yayinda") k.yayinda += s.sayi;
    else if (s.durum === "onay_bekliyor") k.onayda += s.sayi;
    else if (s.durum === "onaylandi" && s.hedef !== "iptal") k.planli += s.sayi;
  }
  return sonuc;
}

/** Depoda yer tutan videoların toplam boyutu. */
export async function depoKullanimi(): Promise<{ bayt: number; adet: number }> {
  const db = await veritabani();
  const [s] = await db
    .select({ bayt: sql<string>`coalesce(sum(${sema.videolar.boyut}), 0)`, adet: count() })
    .from(sema.videolar)
    .where(eq(sema.videolar.durum, "hazir"));
  return { bayt: Number(s?.bayt ?? 0), adet: s?.adet ?? 0 };
}

export type YeniVideo = {
  ad: string;
  tur?: string;
  boyut?: number;
  notlar?: string;
  markaId?: string | null;
  kaynak: Video["kaynak"];
};

function adiDuzenle(ad: string): string {
  const temiz = ad
    .replace(/\.(mp4|mov|m4v)$/i, "")
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (!temiz) throw new IsKurali("Videoya bir ad ver.");
  return temiz;
}

/** Yükleme başlamadan önce kaydı açar ve dosyanın depodaki yerini belirler. */
export async function yuklemeYeriAc(y: YeniVideo, dakika: number): Promise<Video & { dosyaYolu: string; tur: string }> {
  const tur = y.tur || "video/mp4";
  if (!(VIDEO_TURLERI as readonly string[]).includes(tur)) throw new IsKurali("Yalnızca MP4 ve MOV videoları yüklenebilir.");
  if (y.boyut && y.boyut > EN_BUYUK_VIDEO) throw new IsKurali(`Video en fazla ${EN_BUYUK_VIDEO / MB} MB olabilir.`);
  const id = yeniKimlik("vid");
  const db = await veritabani();
  const [v] = await db
    .insert(sema.videolar)
    .values({
      id,
      ad: adiDuzenle(y.ad),
      notlar: y.notlar?.trim().slice(0, 4000) ?? "",
      markaId: y.markaId ?? null,
      kaynak: y.kaynak,
      tur,
      dosyaYolu: videoYolu(id, tur),
      durum: "yukleniyor",
      yuklemeBitis: new Date(Date.now() + dakika * 60_000),
    })
    .returning();
  return v as Video & { dosyaYolu: string; tur: string };
}

async function bozuldu(v: Video, neden: string): Promise<Video> {
  const db = await veritabani();
  await dosyaSil([v.dosyaYolu]).catch(() => {});
  const [yeni] = await db
    .update(sema.videolar)
    .set({ durum: "hata", hata: neden, guncellendi: new Date() })
    .where(and(eq(sema.videolar.id, v.id), eq(sema.videolar.durum, "yukleniyor")))
    .returning();
  return yeni ?? v;
}

/**
 * Yükleme bitti mi diye depoya bakar; bittiyse dosyayı denetleyip kullanıma açar.
 * Birden çok kez çağrılabilir. Dosya henüz gelmediyse kayıt olduğu gibi döner.
 */
export async function yuklemeyiTamamla(id: string, kim: Kim): Promise<Video> {
  const v = await videoGetir(id);
  if (!v) throw new IsKurali("Video bulunamadı.");
  if (v.durum !== "yukleniyor" || !v.dosyaYolu) return v;
  const dosya = await dosyaBilgisi(v.dosyaYolu);
  if (!dosya) {
    // Süre dolduktan sonra biraz daha beklenir: son saniyede başlayan yükleme sürüyor olabilir.
    if (v.yuklemeBitis && v.yuklemeBitis.getTime() + 60 * 60_000 < Date.now()) return bozuldu(v, "Yükleme tamamlanmadı.");
    return v;
  }
  if (dosya.boyut > EN_BUYUK_VIDEO) return bozuldu(v, `Video en fazla ${EN_BUYUK_VIDEO / MB} MB olabilir.`);
  let bilgi;
  try {
    bilgi = await mp4Bilgisi(dosya.boyut, (bas, son) => parcaOku(dosya.url, bas, son));
  } catch (hata) {
    if (hata instanceof Mp4Degil) return bozuldu(v, "Bu dosya geçerli bir MP4 ya da MOV videosu değil.");
    throw hata;
  }
  const db = await veritabani();
  const [hazir] = await db
    .update(sema.videolar)
    .set({
      durum: "hazir",
      hata: null,
      dosyaUrl: dosya.url,
      boyut: dosya.boyut,
      sureSn: bilgi.sureSn,
      genislik: bilgi.genislik,
      yukseklik: bilgi.yukseklik,
      yuklemeBitis: null,
      guncellendi: new Date(),
    })
    .where(and(eq(sema.videolar.id, id), eq(sema.videolar.durum, "yukleniyor")))
    .returning();
  if (!hazir) return (await videoGetir(id)) ?? v; // Aynı anda başka bir istek tamamlamış.
  await olayYaz({ ...kim, tur: "video_eklendi", metin: `Video eklendi: ${hazir.ad}`, videoId: id });
  return hazir;
}

/** Tarayıcı kapandığı için yarım kalan ya da Claude'un doğrudan depoya yüklediği videoları yakalar. */
export async function bekleyenYuklemeleriTamamla(kim: Kim): Promise<void> {
  const db = await veritabani();
  const bekleyen = await db.select({ id: sema.videolar.id }).from(sema.videolar).where(eq(sema.videolar.durum, "yukleniyor")).orderBy(desc(sema.videolar.olusturuldu)).limit(10);
  await Promise.all(bekleyen.map((b) => yuklemeyiTamamla(b.id, kim).catch((hata) => console.error("Yükleme denetlenemedi:", b.id, hataMetni(hata)))));
}

/** Paylaşım bağlantısını dosyanın kendisini indiren adrese çevirir. */
export function indirmeAdresi(adres: string): string {
  let url: URL;
  try {
    url = new URL(adres.trim());
  } catch {
    return adres;
  }
  if (url.hostname === "drive.google.com") {
    const kimlik = /\/file\/d\/([\w-]+)/.exec(url.pathname)?.[1] ?? url.searchParams.get("id");
    if (kimlik) return `https://drive.usercontent.google.com/download?id=${kimlik}&export=download&confirm=t`;
  }
  if (/(^|\.)dropbox\.com$/.test(url.hostname)) url.searchParams.set("dl", "1");
  return url.toString();
}

/** Dış adresi açar; ulaşılamazsa nedenini söyler. */
async function adresiAc(adres: string) {
  try {
    const yanit = await guvenliGet(indirmeAdresi(adres));
    if (yanit.durum === 200) return yanit;
    yanit.govde.destroy();
    throw new IsKurali(`Adres dosyayı vermedi (HTTP ${yanit.durum}). Bağlantı herkese açık olmalı.`);
  } catch (hata) {
    if (hata instanceof AdresReddedildi) throw new IsKurali(hata.message);
    if (hata instanceof IsKurali) throw hata;
    throw new IsKurali("Bu adrese ulaşılamadı. Adresin tarayıcıda açıldığından emin ol.");
  }
}

/**
 * İnternetteki bir videoyu depoya kopyalar. Adres hemen denetlenir ve kayıt
 * açılır; dosyanın kendisi `bitis` ile arkadan gelir, belleğe alınmadan akıtılır.
 */
export async function adrestenEkle(y: YeniVideo & { adres: string }, kim: Kim): Promise<{ kayit: Video; bitis: Promise<Video> }> {
  const { basliklar, govde } = await adresiAc(y.adres);
  const birak = (mesaj: string) => {
    govde.destroy();
    return new IsKurali(mesaj);
  };
  const tur = (basliklar["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
  if (tur && !tur.startsWith("video/") && !["application/octet-stream", "binary/octet-stream", "application/mp4"].includes(tur)) {
    throw birak(tur === "text/html" ? "Bu adres bir video dosyası değil, bir web sayfası açıyor. Dosyanın kendisini indiren adresi ver." : `Bu adres video değil, "${tur}" türünde bir dosya veriyor.`);
  }
  const boyut = Number(basliklar["content-length"] ?? 0);
  if (boyut > EN_BUYUK_VIDEO) throw birak(`Video en fazla ${EN_BUYUK_VIDEO / MB} MB olabilir, bu dosya ${Math.round(boyut / MB)} MB.`);
  try {
    const kayit = await yuklemeYeriAc({ ...y, tur: tur === "video/quicktime" ? tur : "video/mp4" }, 15);
    return { kayit, bitis: depoyaAkit(kayit, govde, kim) };
  } catch (hata) {
    govde.destroy();
    throw hata;
  }
}

async function depoyaAkit(kayit: Video & { dosyaYolu: string; tur: string }, govde: Readable, kim: Kim): Promise<Video> {
  let gelen = 0;
  const olcer = new Transform({
    transform(parca: Buffer, _kodlama, geri) {
      gelen += parca.byteLength;
      if (gelen > EN_BUYUK_VIDEO) geri(new IsKurali(`Video en fazla ${EN_BUYUK_VIDEO / MB} MB olabilir.`));
      else geri(null, parca);
    },
  });
  // Kaynak koparsa hata `olcer` akışına taşınır ve aşağıda yakalanır.
  pipeline(govde, olcer, () => {});
  try {
    await dosyaYaz(kayit.dosyaYolu, Readable.toWeb(olcer) as ReadableStream, kayit.tur);
  } catch (hata) {
    govde.destroy();
    await bozuldu(kayit, hata instanceof IsKurali ? hata.message : "Video indirilirken bağlantı koptu.");
    throw hata instanceof IsKurali ? hata : new IsKurali("Video indirilirken bağlantı koptu. Yeniden dene.");
  }
  const v = await yuklemeyiTamamla(kayit.id, kim);
  if (v.durum !== "hazir") throw new IsKurali(v.hata ?? "Video depoya yazılamadı. Yeniden dene.");
  return v;
}

export async function videoGuncelle(id: string, y: { ad?: string; notlar?: string; markaId?: string | null }): Promise<Video> {
  const db = await veritabani();
  const [v] = await db
    .update(sema.videolar)
    .set({
      ...(y.ad !== undefined ? { ad: adiDuzenle(y.ad) } : {}),
      ...(y.notlar !== undefined ? { notlar: y.notlar.trim().slice(0, 4000) } : {}),
      ...(y.markaId !== undefined ? { markaId: y.markaId } : {}),
      guncellendi: new Date(),
    })
    .where(eq(sema.videolar.id, id))
    .returning();
  if (!v) throw new IsKurali("Video bulunamadı.");
  return v;
}

async function resimYaz(id: string, dosya: Buffer, tur: string, alan: "kapak" | "kareler"): Promise<Video> {
  if (!(KAPAK_TURLERI as readonly string[]).includes(tur)) throw new IsKurali("Kapak JPG, PNG ya da WebP olmalı.");
  if (dosya.byteLength > EN_BUYUK_KAPAK) throw new IsKurali(`Kapak en fazla ${EN_BUYUK_KAPAK / MB} MB olabilir.`);
  const eski = await videoGetir(id);
  if (!eski) throw new IsKurali("Video bulunamadı.");
  const yazilan = await dosyaYaz(kapakYolu(id, tur), dosya, tur);
  const db = await veritabani();
  const [v] = await db
    .update(sema.videolar)
    .set({ ...(alan === "kapak" ? { kapakUrl: yazilan.url, kapakYolu: yazilan.yol } : { karelerUrl: yazilan.url, karelerYolu: yazilan.yol }), guncellendi: new Date() })
    .where(eq(sema.videolar.id, id))
    .returning();
  await dosyaSil([alan === "kapak" ? eski.kapakYolu : eski.karelerYolu]).catch(() => {});
  return v!;
}

/** Kapak, tarayıcıda videodan alınan karedir. Instagram ve YouTube'a da gönderilir. */
export const kapakYaz = (id: string, dosya: Buffer, tur: string): Promise<Video> => resimYaz(id, dosya, tur, "kapak");

/** Videonun kare özeti: Claude'un videoyu görmesi için */
export const karelerYaz = (id: string, dosya: Buffer, tur: string): Promise<Video> => resimYaz(id, dosya, tur, "kareler");

function resimTuru(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.subarray(0, 4).toString("latin1") === "\x89PNG") return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** İnternetteki bir resmi kapak yapar. */
export async function kapakAdresten(id: string, adres: string): Promise<Video> {
  if (!(await videoGetir(id))) throw new IsKurali("Video bulunamadı.");
  const { govde } = await adresiAc(adres);
  const parcalar: Buffer[] = [];
  let boyut = 0;
  try {
    for await (const p of govde as AsyncIterable<Buffer>) {
      boyut += p.byteLength;
      if (boyut > EN_BUYUK_KAPAK) throw new IsKurali(`Kapak en fazla ${EN_BUYUK_KAPAK / MB} MB olabilir.`);
      parcalar.push(p);
    }
  } catch (hata) {
    govde.destroy();
    throw hata instanceof IsKurali ? hata : new IsKurali("Resim indirilirken bağlantı koptu. Yeniden dene.");
  }
  const resim = Buffer.concat(parcalar);
  const tur = resimTuru(resim);
  if (!tur) throw new IsKurali("Bu adres JPG, PNG ya da WebP türünde bir resim vermiyor.");
  return kapakYaz(id, resim, tur);
}

/** Videoyu siler. Bekleyen paylaşımı varsa silmez; geçmiş paylaşımı varsa yalnızca dosyayı siler. */
export async function videoSil(id: string, kim: Kim): Promise<void> {
  const v = await videoGetir(id);
  if (!v) return;
  const db = await veritabani();
  const paylasimlar = await db
    .select({ ad: sema.paylasimlar.ad, durum: sema.paylasimlar.durum, hedef: sema.hedefler.durum })
    .from(sema.paylasimlar)
    .leftJoin(sema.hedefler, eq(sema.hedefler.paylasimId, sema.paylasimlar.id))
    .where(eq(sema.paylasimlar.videoId, id));
  const bitmemis = [...new Set(paylasimlar.filter((p) => p.durum !== "iptal" && (p.durum !== "onaylandi" || (p.hedef && BITMEMIS.includes(p.hedef)))).map((p) => `"${p.ad}"`))];
  if (bitmemis.length) throw new IsKurali(`Bu videonun bitmemiş paylaşımı var: ${bitmemis.slice(0, 3).join(", ")}. Önce onu iptal et, sonra videoyu sil.`);
  await dosyaSil([v.dosyaYolu, v.kapakYolu, v.karelerYolu]);
  if (paylasimlar.length) {
    await db
      .update(sema.videolar)
      .set({ durum: "temizlendi", temizlendi: new Date(), dosyaUrl: null, dosyaYolu: null, kapakUrl: null, kapakYolu: null, karelerUrl: null, karelerYolu: null, guncellendi: new Date() })
      .where(eq(sema.videolar.id, id));
  } else {
    await db.delete(sema.videolar).where(eq(sema.videolar.id, id));
  }
  await olayYaz({ ...kim, tur: "video_silindi", metin: `Video silindi: ${v.ad}` });
}

/** Her yere çıkmış videoların dosyasını siler; depo böylece dolmaz. */
export async function yayinlananlariTemizle(gun: number): Promise<number> {
  const db = await veritabani();
  const sinir = new Date(Date.now() - gun * 86_400_000);
  const p = sema.paylasimlar;
  const h = sema.hedefler;
  const acikIs = db
    .select({ bir: sql`1` })
    .from(p)
    .leftJoin(h, eq(h.paylasimId, p.id))
    .where(and(eq(p.videoId, sema.videolar.id), or(inArray(p.durum, ["taslak", "onay_bekliyor", "duzeltme"]), and(eq(p.durum, "onaylandi"), or(inArray(h.durum, BITMEMIS), gt(h.bitti, sinir))))));
  const biten = await db
    .select({ id: sema.videolar.id, yol: sema.videolar.dosyaYolu })
    .from(sema.videolar)
    .where(
      and(
        eq(sema.videolar.durum, "hazir"),
        isNotNull(sema.videolar.dosyaYolu),
        lt(sema.videolar.olusturuldu, sinir),
        sql`exists (select 1 from paylasimlar p2 join hedefler h2 on h2.paylasim_id = p2.id where p2.video_id = ${sema.videolar.id} and h2.durum = 'yayinda')`,
        notExists(acikIs),
      ),
    )
    .limit(50);
  for (const v of biten) {
    await dosyaSil([v.yol]);
    await db.update(sema.videolar).set({ durum: "temizlendi", temizlendi: new Date(), dosyaUrl: null, dosyaYolu: null, guncellendi: new Date() }).where(eq(sema.videolar.id, v.id));
  }
  return biten.length;
}
