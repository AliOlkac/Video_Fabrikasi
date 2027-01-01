import { and, asc, desc, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import { ayarOku } from "./ayarlar";
import { dilKodu } from "./dil";
import { sema, veritabani, type Islem } from "./db/baglanti";
import type { Hedef, HedefDurumu, Marka, Paylasim, PaylasimDurumu, Video } from "./db/sema";
import { hesaplariGetir, type HesapGorunum } from "./hesaplar";
import { IsKurali, SurumDegisti } from "./hata";
import { yeniKimlik } from "./kimlik";
import { markalariGetir } from "./markalar";
import { metinSorunlari, metniDuzenle } from "./metin";
import { olayYaz, type Kim } from "./olay";
import { onayGerekirMi, yoneticiDurdurmus } from "./onay-kurali";
import { bastanAdim, EN_COK_GECIKME_MS, genelDurum, izVar, REDDEDILDI, retsiz, retVar, type GenelDurum } from "./paylasim-durumu";
import { yayinIzniEksik } from "./platformlar/meta";
import { TIKTOK_GIZLILIKLERI, YOUTUBE_GIZLILIKLERI, YOUTUBE_KATEGORILERI } from "./platformlar/secenekler";
import { PLATFORM_ADI, PLATFORMLAR, type HedefAyarlari } from "./platformlar/tipler";
import { videoSorunlari } from "./platformlar/video-kurallari";
import { kapakAdresten } from "./videolar";
import { yayiniBaslat } from "./yayin/baslat";
import { cumledeZaman } from "./zaman";

/**
 * Bir video + gideceği hesaplar + her hesabın metni = paylaşım.
 *
 * Yönetici her zaman ekranda gördüğü sürümü onaylar. Metin, hesap, saat ya da
 * karar değişince `surum` artar; eski sürüme verilmiş onay ve eski zamanlayıcı
 * geçersiz olur. Bütün değişiklikler paylaşım satırını kilitleyerek yapılır,
 * yayın motoru da aynı satırı kilitler; ikisi birbirinin altını oyamaz.
 */

export type HedefTam = Hedef & { hesap: HesapGorunum };
export type PaylasimTam = Paylasim & { video: Video; marka: Marka | null; hedefler: HedefTam[]; genel: GenelDurum };

export type HedefGirdisi = {
  hesapId: string;
  baslik?: string;
  aciklama?: string;
  etiketler?: string[];
  ayarlar?: HedefAyarlari;
};

/** Metni ve hesabı değiştirilebilen hedefler: henüz çıkmamış ve şu an yüklenmeyenler. */
const DEGISEBILIR: HedefDurumu[] = ["bekliyor", "hata"];
/** Yayın saati bu kadar geçmişse "geç kalmış" sayılmaz, hemen yayınlanır. */
const GECIKME_PAYI_MS = 15 * 60_000;

/* ---- Okuma ---- */

async function tamamla(satirlar: Paylasim[]): Promise<PaylasimTam[]> {
  if (satirlar.length === 0) return [];
  const db = await veritabani();
  const [videolar, hedefler, hesaplar, markalar] = await Promise.all([
    db
      .select()
      .from(sema.videolar)
      .where(inArray(sema.videolar.id, [...new Set(satirlar.map((p) => p.videoId))])),
    db
      .select()
      .from(sema.hedefler)
      .where(
        inArray(
          sema.hedefler.paylasimId,
          satirlar.map((p) => p.id),
        ),
      ),
    hesaplariGetir({ kapaliDahil: true }),
    markalariGetir(),
  ]);
  const simdi = new Date();
  return satirlar.map((p) => {
    const bunun = hedefler
      .filter((h) => h.paylasimId === p.id)
      .map((h) => ({ ...h, hesap: hesaplar.find((x) => x.id === h.hesapId)! }))
      .sort((a, b) => PLATFORMLAR.indexOf(a.platform) - PLATFORMLAR.indexOf(b.platform));
    // Hesap sonradan başka markaya bağlanmışsa o markanın dili ve kuralları geçerlidir.
    const markaIdler = bunun.map((h) => h.hesap.markaId).filter((m) => m !== null);
    const markaId = markaIdler.length && !markaIdler.includes(p.markaId!) ? markaIdler[0] : p.markaId;
    return {
      ...p,
      video: videolar.find((v) => v.id === p.videoId)!,
      marka: markalar.find((m) => m.id === markaId) ?? null,
      hedefler: bunun,
      genel: genelDurum(p, bunun, simdi),
    };
  });
}

export async function paylasimGetir(id: string): Promise<PaylasimTam | null> {
  const db = await veritabani();
  const satirlar = await db.select().from(sema.paylasimlar).where(eq(sema.paylasimlar.id, id)).limit(1);
  return (await tamamla(satirlar))[0] ?? null;
}

export const GORUNUMLER = ["bekleyen", "planli", "senden_beklenen", "gecmis", "hepsi"] as const;
export type Gorunum = (typeof GORUNUMLER)[number];

const HEDEFI_VAR = (durumlar: HedefDurumu[]) =>
  sql`exists (select 1 from hedefler h where h.paylasim_id = ${sema.paylasimlar.id} and h.durum in (${sql.join(
    durumlar.map((d) => sql`${d}`),
    sql`, `,
  )}))`;

/** Yayınlandı ama platformun eklediği bir not var ("gizliye alındı" gibi) ve yönetici henüz görmedi. */
const YENI_UYARI = sql`exists (select 1 from hedefler h where h.paylasim_id = ${sema.paylasimlar.id} and h.durum = 'yayinda' and h.uyari is not null and not h.uyari_goruldu)`;

/** Takvimdeki yeri: planlanan saat, yoksa onaylandığı ya da oluşturulduğu an. */
const YER = sql`coalesce(${sema.paylasimlar.zaman}, ${sema.paylasimlar.onaylandi}, ${sema.paylasimlar.olusturuldu})`;

type Suzgec = {
  gorunum?: Gorunum;
  durumlar?: PaylasimDurumu[];
  markaId?: string;
  hesapId?: string;
  videoId?: string;
  bas?: Date;
  son?: Date;
  /** Verilmezse bekleyenler ve planlılar eskiden yeniye, diğerleri yeniden eskiye sıralanır. */
  eskidenYeniye?: boolean;
  sinir?: number;
  atla?: number;
};

export async function paylasimlariGetir(s: Suzgec): Promise<PaylasimTam[]> {
  const db = await veritabani();
  const p = sema.paylasimlar;
  const gorunum = s.gorunum ?? "hepsi";
  const kosullar = [
    gorunum === "bekleyen" ? inArray(p.durum, ["onay_bekliyor", "duzeltme", "taslak"]) : undefined,
    gorunum === "planli" ? and(eq(p.durum, "onaylandi"), HEDEFI_VAR(["bekliyor", "yayinlaniyor"])) : undefined,
    gorunum === "senden_beklenen"
      ? or(and(ne(p.durum, "iptal"), or(HEDEFI_VAR(["elle_bekliyor", "gelen_kutusunda", "belirsiz"]), YENI_UYARI)), and(eq(p.durum, "onaylandi"), HEDEFI_VAR(["hata"])))
      : undefined,
    gorunum === "gecmis" ? and(eq(p.durum, "onaylandi"), sql`not ${HEDEFI_VAR(["bekliyor", "yayinlaniyor"])}`) : undefined,
    s.durumlar ? inArray(p.durum, s.durumlar) : undefined,
    // Hesap sonradan başka markaya bağlanmış olabilir: paylaşım, hesaplarının bugünkü markasında görünür.
    s.markaId
      ? sql`case when exists (select 1 from hedefler h join hesaplar x on x.id = h.hesap_id where h.paylasim_id = ${p.id} and x.marka_id is not null)
          then exists (select 1 from hedefler h join hesaplar x on x.id = h.hesap_id where h.paylasim_id = ${p.id} and x.marka_id = ${s.markaId})
          else ${p.markaId} = ${s.markaId} end`
      : undefined,
    s.videoId ? eq(p.videoId, s.videoId) : undefined,
    s.hesapId ? sql`exists (select 1 from hedefler h where h.paylasim_id = ${p.id} and h.hesap_id = ${s.hesapId})` : undefined,
    s.bas ? gte(YER, s.bas) : undefined,
    s.son ? lte(YER, s.son) : undefined,
  ];
  const ileri = s.eskidenYeniye ?? (gorunum === "bekleyen" || gorunum === "planli");
  const satirlar = await db
    .select()
    .from(p)
    .where(and(...kosullar))
    .orderBy(
      // Onay bekleyenler taslak ve düzeltmelerden önce gelir.
      ...(gorunum === "bekleyen" ? [sql`case ${p.durum} when 'onay_bekliyor' then 0 when 'duzeltme' then 1 else 2 end`] : []),
      ileri ? asc(YER) : desc(YER),
      // Aynı saate planlananlar sayfalar arasında yer değiştirmesin.
      ileri ? asc(p.id) : desc(p.id),
    )
    .limit(s.sinir ?? 50)
    .offset(s.atla ?? 0);
  return tamamla(satirlar);
}

/* ---- Denetim ---- */

const TEMEL_AYARLAR: Record<HesapGorunum["platform"], HedefAyarlari> = {
  youtube: { gizlilik: "public", kategori: "22", dil: "tr" },
  tiktok: { mod: "taslak" },
  instagram: { akistaGoster: true },
  facebook: {},
};

const ILGILI_AYARLAR: Record<HesapGorunum["platform"], (keyof HedefAyarlari)[]> = {
  youtube: ["gizlilik", "kategori", "cocukIcin", "yapayZeka", "dil"],
  tiktok: ["mod", "gizlilik", "yorum", "duet", "dikis", "markaIcerigi", "kendiMarkam", "yapayZeka"],
  instagram: ["akistaGoster", "yapayZeka"],
  facebook: ["yapayZeka"],
};

function ayarlariKur(hesap: HesapGorunum, marka: Marka | undefined, ...katmanlar: (HedefAyarlari | undefined)[]): HedefAyarlari {
  const kod = dilKodu(marka?.rehber.dil ?? "");
  const dil = kod ? { dil: kod } : undefined;
  const hepsi = Object.assign({}, TEMEL_AYARLAR[hesap.platform], dil, marka?.varsayilan[hesap.platform], ...katmanlar) as HedefAyarlari;
  return Object.fromEntries(ILGILI_AYARLAR[hesap.platform].filter((k) => hepsi[k] !== undefined).map((k) => [k, hepsi[k]]));
}

function ayarSorunlari(hesap: HesapGorunum, a: HedefAyarlari): string[] {
  const s: string[] = [];
  if (hesap.platform === "youtube") {
    if (!YOUTUBE_GIZLILIKLERI[a.gizlilik ?? ""]) s.push(`Görünürlük şunlardan biri olmalı: ${Object.keys(YOUTUBE_GIZLILIKLERI).join(", ")}.`);
    if (!YOUTUBE_KATEGORILERI[a.kategori ?? ""]) {
      s.push(
        `Kategori numarası şunlardan biri olmalı: ${Object.entries(YOUTUBE_KATEGORILERI)
          .map(([k, v]) => `${k} (${v})`)
          .join(", ")}.`,
      );
    }
  }
  if (hesap.platform === "tiktok" && a.mod === "dogrudan" && hesap.baglantiTuru === "api") {
    if (!hesap.kapsamlar.includes("video.publish")) s.push("Bu TikTok hesabı doğrudan yayına izinli bağlanmamış; 'taslak' yolunu kullan.");
    if (!TIKTOK_GIZLILIKLERI[a.gizlilik ?? ""]) s.push(`Doğrudan yayında görünürlük seçilmeli: ${Object.keys(TIKTOK_GIZLILIKLERI).join(", ")}.`);
  }
  return s;
}

/** Yeni paylaşım formunun bu hesap için açılışta göstereceği seçimler */
export function varsayilanAyarlar(hesap: HesapGorunum, marka: Marka | undefined): HedefAyarlari {
  return ayarlariKur(hesap, marka);
}

export type Denetim = { hatalar: string[]; uyarilar: string[] };

type DenetlenecekHedef = Pick<Hedef, "baslik" | "aciklama" | "etiketler" | "ayarlar"> & { hesap: HesapGorunum };

/**
 * Yayından önce yakalanabilecek bütün sorunlar tek seferde toplanır.
 * @param yumusak Bu hesaptaki sorun şimdilik yalnızca uyarıdır; onaylanırken yeniden denetlenir.
 */
export function denetle<T extends DenetlenecekHedef>(video: Video, hedefler: T[], yumusak: (h: T) => boolean = () => false): Denetim {
  const d: Denetim = { hatalar: [], uyarilar: [] };
  if (video.durum === "yukleniyor") d.hatalar.push("Video henüz yüklenmedi.");
  else if (video.durum === "hata") d.hatalar.push(`Video kullanılamıyor: ${video.hata ?? "dosya bozuk"}`);
  else if (video.durum === "temizlendi") d.hatalar.push("Videonun dosyası depodan silinmiş. Videoyu yeniden yükle.");
  if (hedefler.length === 0) d.hatalar.push("En az bir hesap seçilmeli.");
  for (const h of hedefler) {
    const bas = `${PLATFORM_ADI[h.hesap.platform]} (${h.hesap.ad}): `;
    const hata = (mesaj: string) => (yumusak(h) ? d.uyarilar.push(`${bas}Yayından önce düzeltilmeli. ${mesaj}`) : d.hatalar.push(bas + mesaj));
    if (h.hesap.durum === "kapali") hata("Bu hesap panelden kaldırılmış.");
    if (h.hesap.durum === "yeniden_bagla") hata("Hesabın izni düşmüş. Panelde Hesaplar sayfasından yeniden bağla.");
    else if (h.hesap.baglantiTuru === "api") {
      const eksik = yayinIzniEksik(h.hesap.platform, h.hesap.kapsamlar);
      if (eksik.length) hata(`Meta jetonunda yayın izni yok (${eksik.join(", ")}). Panelde Kurulum sayfasından bu izinle yeni jeton üretilmeli.`);
    }
    for (const m of ayarSorunlari(h.hesap, h.ayarlar)) hata(m);
    for (const s of [...metinSorunlari(h.hesap.platform, h), ...videoSorunlari(h.hesap.platform, video, h.hesap)]) {
      if (s.tur === "hata") hata(s.mesaj);
      else d.uyarilar.push(bas + s.mesaj);
    }
  }
  return d;
}

/** Taslak yarım bırakılabilir: eksikleri uyarı olarak döner, onaylanırken yeniden denetlenir. */
function taslakIcin(d: Denetim, hesapSayisi: number): Denetim {
  if (hesapSayisi === 0) return d;
  return { hatalar: [], uyarilar: [...d.hatalar.map((h) => `Onaydan önce düzeltilmeli: ${h}`), ...d.uyarilar] };
}

function hataVarsaAt(d: Denetim): void {
  if (d.hatalar.length === 1) throw new IsKurali(d.hatalar[0]!);
  if (d.hatalar.length > 1) throw new IsKurali(`Paylaşım hazırlanamadı, ${d.hatalar.length} sorun var.`, d.hatalar);
}

function zamaniDenetle(zaman: Date | null): void {
  if (!zaman) return;
  if (zaman.getTime() < Date.now() - GECIKME_PAYI_MS) throw new IsKurali("Yayın saati geçmişte kalmış. İleri bir saat ver.");
  if (zaman.getTime() > Date.now() + 366 * 86_400_000) throw new IsKurali("Yayın saati en fazla bir yıl sonrası olabilir.");
}

/** Vazgeçilmiş ama videosu platforma gitmiş hedef: video orada olabilir. */
const IZ_BIRAKMIS = sql`(${sema.hedefler.durum} = 'iptal' and 'true' in (${sema.hedefler.adim} ->> 'gitti', ${sema.hedefler.adim} ->> 'tekrar'))`;

const GONDERILMISTI = "bu video daha önce gönderildi, yayınlanmış olabilir";

const hesapBasi = (h: Pick<HesapGorunum, "platform" | "ad">) => `${PLATFORM_ADI[h.platform]} (${h.ad}): `;

/** Aynı video aynı hesaba ikinci kez gidecek: izin verildiyse uyarı, verilmediyse engel. */
function tekrarYaz(d: Denetim, cumle: string, tekrarIzni: boolean | undefined, kim: Kim): void {
  if (tekrarIzni) d.uyarilar.push(cumle);
  else d.hatalar.push(kim.kim === "claude" ? `${cumle} Kullanıcı ikinci kez yayınlamayı açıkça istediyse tekrar_izni: true ver.` : cumle);
}

/** Aynı videonun aynı hesaptaki diğer kaydı için tek cümle; hem Claude hem yönetici bunu görür. */
function oncekiCumlesi(o: { hedef: HedefDurumu; bitti: Date | null }, dilim: string): string {
  switch (o.hedef) {
    case "yayinda":
      return `bu video zaten yayınlandı${o.bitti ? ` (${cumledeZaman(o.bitti, dilim)})` : ""}`;
    case "gelen_kutusunda":
      return "bu video TikTok gelen kutusunda paylaşılmayı bekliyor";
    case "belirsiz":
    case "iptal":
      return GONDERILMISTI;
    default:
      return "bu video için bekleyen bir paylaşım zaten var";
  }
}

/**
 * Onay kartlarında gösterilir: bu paylaşımdaki video aynı hesapta daha önce
 * yayınlandı mı ya da başka bir paylaşımla sırada mı?
 */
export async function oncekiYayinlar(paylasimlar: PaylasimTam[], dilim: string): Promise<Map<string, string[]>> {
  const sonuc = new Map<string, string[]>();
  const hepsi = paylasimlar.flatMap((p) => p.hedefler.filter((h) => DEGISEBILIR.includes(h.durum)).map((h) => ({ p, h })));
  if (!hepsi.length) return sonuc;
  const db = await veritabani();
  const p = sema.paylasimlar;
  const h = sema.hedefler;
  const kayitlar = await db
    .select({ id: p.id, ad: p.ad, videoId: p.videoId, hesapId: h.hesapId, hedef: h.durum, bitti: h.bitti })
    .from(h)
    .innerJoin(p, eq(p.id, h.paylasimId))
    .where(
      and(
        inArray(p.videoId, [...new Set(paylasimlar.map((x) => x.videoId))]),
        inArray(h.hesapId, [...new Set(hepsi.map((x) => x.h.hesapId))]),
        or(and(ne(p.durum, "iptal"), ne(h.durum, "iptal")), IZ_BIRAKMIS),
      ),
    )
    .limit(500);
  for (const x of hepsi) {
    // Bu hesaptan vazgeçilmiş, sonra aynı paylaşıma yeniden eklenmiş.
    if (izVar(x.h.adim)) sonuc.set(x.p.id, [...(sonuc.get(x.p.id) ?? []), `${hesapBasi(x.h.hesap)}${GONDERILMISTI}.`]);
    for (const k of kayitlar) {
      if (k.id === x.p.id || k.videoId !== x.p.videoId || k.hesapId !== x.h.hesapId) continue;
      sonuc.set(x.p.id, [...(sonuc.get(x.p.id) ?? []), `${hesapBasi(x.h.hesap)}${oncekiCumlesi(k, dilim)}.`]);
    }
  }
  return sonuc;
}

/**
 * Aynı videonun aynı hesaba ikinci kez gitmesini ve saat çakışmasını yakalar.
 * Video satırını işlem bitene kadar kilitler: aynı anda gelen iki istek birbirini
 * görmeden aynı paylaşımı iki kez açamaz.
 *
 * @param y.yeniler Aynı videonun aranacağı hesaplar; verilmezse hepsi
 */
async function cakismalar(
  tx: Islem,
  y: { videoId: string; hesaplar: HesapGorunum[]; yeniler?: Set<string>; zaman: Date | null; haricId?: string; tekrarIzni?: boolean; kim: Kim },
  dilim: string,
): Promise<Denetim> {
  await tx.select({ id: sema.videolar.id }).from(sema.videolar).where(eq(sema.videolar.id, y.videoId)).for("no key update");
  const p = sema.paylasimlar;
  const h = sema.hedefler;
  const digerleri = await tx
    .select({ id: p.id, ad: p.ad, zaman: p.zaman, videoId: p.videoId, hesapId: h.hesapId, hedef: h.durum, bitti: h.bitti })
    .from(h)
    .innerJoin(p, eq(p.id, h.paylasimId))
    .where(
      and(
        inArray(
          h.hesapId,
          y.hesaplar.map((x) => x.id),
        ),
        y.haricId ? ne(p.id, y.haricId) : undefined,
        or(
          and(
            ne(p.durum, "iptal"),
            ne(h.durum, "iptal"),
            sql`(${p.videoId} = ${y.videoId} or ${p.zaman} between ${new Date((y.zaman?.getTime() ?? 0) - 30 * 60_000)} and ${new Date((y.zaman?.getTime() ?? 0) + 30 * 60_000)})`,
          ),
          and(eq(p.videoId, y.videoId), IZ_BIRAKMIS),
        ),
      ),
    );
  const d: Denetim = { hatalar: [], uyarilar: [] };
  for (const o of digerleri) {
    const hesap = y.hesaplar.find((x) => x.id === o.hesapId)!;
    const bas = hesapBasi(hesap);
    if (o.videoId === y.videoId) {
      if (y.yeniler && !y.yeniler.has(o.hesapId)) continue;
      tekrarYaz(d, `${bas}${oncekiCumlesi(o, dilim)}: "${o.ad}" (${o.id}).`, y.tekrarIzni, y.kim);
    } else {
      d.uyarilar.push(`${bas}aynı saatlerde başka bir paylaşım var: "${o.ad}", ${cumledeZaman(o.zaman!, dilim)}.`);
    }
  }
  return d;
}

/* ---- Yazma ---- */

async function hesaplariBul(idler: string[]): Promise<HesapGorunum[]> {
  const hepsi = await hesaplariGetir({ kapaliDahil: true });
  if (new Set(idler).size !== idler.length) throw new IsKurali("Aynı hesap bir paylaşıma iki kez eklenemez.");
  return idler.map((id) => {
    const h = hepsi.find((x) => x.id === id);
    if (!h) throw new IsKurali(`"${id}" numaralı bir hesap yok. Hesap numaralarını hesap listesinden al.`);
    return h;
  });
}

async function kilitle(tx: Islem, id: string, surum?: number): Promise<{ p: Paylasim; hedefler: Hedef[] }> {
  const [p] = await tx.select().from(sema.paylasimlar).where(eq(sema.paylasimlar.id, id)).for("update");
  if (!p) throw new IsKurali("Paylaşım bulunamadı.");
  if (surum !== undefined && p.surum !== surum) throw new SurumDegisti();
  const hedefler = await tx.select().from(sema.hedefler).where(eq(sema.hedefler.paylasimId, id)).orderBy(asc(sema.hedefler.id)).for("update");
  return { p, hedefler };
}

const TEMIZ_HEDEF = {
  durum: "bekliyor" as const,
  asama: null,
  deneme: 0,
  sonraki: null,
  kilit: null,
  kilitBitis: null,
  hata: null,
  hataKodu: null,
  hataTeknik: null,
  uyari: null,
};

export type YeniPaylasim = {
  videoId: string;
  ad?: string;
  zaman?: Date | null;
  claudeNotu?: string;
  hedefler: HedefGirdisi[];
  taslak?: boolean;
  /** Aynı video aynı hesaba bilerek ikinci kez gönderiliyor */
  tekrarIzni?: boolean;
  /** Claude, onay istemeyen markada saat vermeden yayınlayacağını biliyor */
  hemen?: boolean;
};

const HEMEN_MI =
  "Bu marka onay beklemiyor ve saat verilmedi: paylaşım hemen yayınlanır, geri alınamaz. Kullanıcı hemen yayınlamanı açıkça istediyse hemen: true ver; istemediyse bir saat belirle ya da taslak olarak sakla.";

export type Sonuc = { paylasim: PaylasimTam; uyarilar: string[] };

export async function paylasimOlustur(y: YeniPaylasim, kim: Kim): Promise<Sonuc> {
  const db = await veritabani();
  const [video] = await db.select().from(sema.videolar).where(eq(sema.videolar.id, y.videoId)).limit(1);
  if (!video) throw new IsKurali(`"${y.videoId}" numaralı bir video yok.`);
  const [hesaplar, markalar, dilim] = await Promise.all([hesaplariBul(y.hedefler.map((h) => h.hesapId)), markalariGetir(), ayarOku("saatDilimi")]);
  const zaman = y.zaman ?? null;
  zamaniDenetle(zaman);
  const hazir = y.hedefler.map((g, i) => {
    const hesap = hesaplar[i]!;
    return {
      hesap,
      ...metniDuzenle(hesap.platform, { baslik: g.baslik ?? "", aciklama: g.aciklama ?? "", etiketler: g.etiketler ?? [] }),
      ayarlar: ayarlariKur(
        hesap,
        markalar.find((m) => m.id === hesap.markaId),
        g.ayarlar,
      ),
    };
  });
  let d = denetle(video, hazir);
  if (y.taslak) d = taslakIcin(d, hazir.length);

  const id = yeniKimlik("pay");
  const kuralsiz = await db.transaction(async (tx) => {
    const idler = hesaplar.map((h) => h.id);
    if (hesaplar.length) {
      const c = await cakismalar(tx, { videoId: video.id, hesaplar, zaman, tekrarIzni: y.tekrarIzni, kim }, dilim);
      d.hatalar.push(...c.hatalar);
      d.uyarilar.push(...c.uyarilar);
    }
    hataVarsaAt(d);
    const kuralsiz = !y.taslak && !(await onayGerekirMi(tx, idler)) && !(kim.kim === "claude" && (await yoneticiDurdurmus(tx, video.id, idler)));
    if (kuralsiz && !zaman && kim.kim === "claude" && !y.hemen) throw new IsKurali(HEMEN_MI);
    await tx.insert(sema.paylasimlar).values({
      id,
      videoId: video.id,
      markaId: hesaplar.find((h) => h.markaId)?.markaId ?? video.markaId,
      // Dosya adından ("aslan_son_v2") önce, varsa YouTube başlığı daha anlaşılır.
      ad: (y.ad?.trim() || y.hedefler.find((h) => h.baslik?.trim())?.baslik?.trim() || video.ad).slice(0, 120),
      durum: y.taslak ? "taslak" : kuralsiz ? "onaylandi" : "onay_bekliyor",
      zaman,
      claudeNotu: y.claudeNotu?.trim().slice(0, 1000) || null,
      olusturan: kim.kim === "claude" ? "claude" : "panel",
      ...(kuralsiz ? { onaylandi: new Date(), onaylayan: "marka_kurali" as const } : {}),
    });
    await tx.insert(sema.hedefler).values(hazir.map(({ hesap, ...h }) => ({ id: yeniKimlik("hdf"), paylasimId: id, hesapId: hesap.id, platform: hesap.platform, ...h })));
    return kuralsiz;
  });
  const paylasim = (await paylasimGetir(id))!;
  await olayYaz({
    ...kim,
    tur: "paylasim_hazirlandi",
    metin: `${y.taslak ? "Taslak hazırlandı" : kuralsiz ? "Marka kuralıyla onaylandı" : kim.kim === "claude" ? "Onayına sunuldu" : "Hazırladın"}: ${paylasim.ad}`,
    paylasimId: id,
  });
  if (kuralsiz) await yayiniBaslat(paylasim);
  return { paylasim, uyarilar: d.uyarilar };
}

export type PaylasimDegisikligi = {
  videoId?: string;
  ad?: string;
  /** null: onaylanınca hemen yayınla */
  zaman?: Date | null;
  claudeNotu?: string;
  /** Yalnızca verilen alanlar değişir; listede olmayan hesap olduğu gibi kalır. */
  hedefler?: HedefGirdisi[];
  cikar?: string[];
  /** Taslağı ya da düzeltilen paylaşımı onaya gönder */
  gonder?: boolean;
  tekrarIzni?: boolean;
  /** bkz. `YeniPaylasim.hemen` */
  hemen?: boolean;
};

/**
 * Paylaşımı değiştirir. Yöneticinin kendi düzenlemesi verdiği onayı bozmaz.
 * Claude'un onaydan sonraki her değişikliği paylaşımı yeniden onaya düşürür.
 */
export async function paylasimGuncelle(id: string, surum: number, y: PaylasimDegisikligi, kim: Kim): Promise<Sonuc> {
  const db = await veritabani();
  const [markalar, dilim] = await Promise.all([markalariGetir(), ayarOku("saatDilimi")]);
  const hesaplar = await hesaplariGetir({ kapaliDahil: true });
  if (y.zaman !== undefined) zamaniDenetle(y.zaman);
  await hesaplariBul((y.hedefler ?? []).map((h) => h.hesapId));

  const uyarilar = await db.transaction(async (tx) => {
    const { p, hedefler } = await kilitle(tx, id, surum);
    if (p.durum === "iptal") throw new IsKurali("Bu paylaşım iptal edilmiş; değiştirilemez. Yenisini hazırla.");
    // Yöneticinin önündeyken kalan hesabı çıkarılıp geçmişe inen paylaşımda da onay yoktur; yeni hesap yine ondan geçer.
    const yoneticide = p.durum === "onay_bekliyor" || p.durum === "duzeltme" || (p.durum === "onaylandi" && p.onaylayan === null);
    if (kim.kim === "claude" && yoneticide && y.gonder === false) {
      throw new IsKurali("Bu paylaşım yöneticinin önünde; taslağa geri alınamaz. Kullanıcı vazgeçtiyse paylasim_iptal kullan.");
    }
    if (hedefler.some((h) => h.durum === "yayinlaniyor")) throw new IsKurali("Bu paylaşım şu anda yayınlanıyor. Bitince yeniden dene.");
    const acik = hedefler.filter((h) => DEGISEBILIR.includes(h.durum));
    if (acik.length === 0 && !y.hedefler?.length) throw new IsKurali("Bu paylaşım yayınlanmış; artık değiştirilemez.");
    const baslamis = hedefler.some((h) => !DEGISEBILIR.includes(h.durum) && h.durum !== "iptal");

    const videoId = y.videoId ?? p.videoId;
    if (videoId !== p.videoId && baslamis) throw new IsKurali("Bazı hesaplarda yayınlandığı için video değiştirilemez.");
    if (videoId !== p.videoId && hedefler.some((h) => izVar(h.adim))) {
      throw new IsKurali("Video bir hesaba gönderilmiş, orada yayınlanmış olabilir; bu yüzden değiştirilemez. Yeni videoyla yeni bir paylaşım hazırla.");
    }
    const [video] = await tx.select().from(sema.videolar).where(eq(sema.videolar.id, videoId)).limit(1);
    if (!video) throw new IsKurali(`"${videoId}" numaralı bir video yok.`);

    const cikar = new Set(y.cikar ?? []);
    for (const hesapId of cikar) {
      const h = hedefler.find((x) => x.hesapId === hesapId);
      if (!h) throw new IsKurali(`Çıkarılmak istenen hesap (${hesapId}) bu paylaşımda yok.`);
      if (!DEGISEBILIR.includes(h.durum)) throw new IsKurali("Yayınlanmış bir hesap paylaşımdan çıkarılamaz.");
    }
    for (const g of y.hedefler ?? []) {
      const h = hedefler.find((x) => x.hesapId === g.hesapId);
      if (h && !DEGISEBILIR.includes(h.durum) && h.durum !== "iptal") throw new IsKurali("Yayınlanmış bir hesabın metni buradan değiştirilemez.");
    }

    const degisen = (y.hedefler ?? []).map((g) => {
      const hesap = hesaplar.find((x) => x.id === g.hesapId)!;
      const eski = hedefler.find((x) => x.hesapId === g.hesapId);
      return {
        eski,
        hesap,
        ...metniDuzenle(hesap.platform, {
          baslik: g.baslik ?? eski?.baslik ?? "",
          aciklama: g.aciklama ?? eski?.aciklama ?? "",
          etiketler: g.etiketler ?? eski?.etiketler ?? [],
        }),
        ayarlar: ayarlariKur(
          hesap,
          markalar.find((m) => m.id === hesap.markaId),
          eski?.ayarlar,
          g.ayarlar,
        ),
      };
    });
    const dokunulmayan = acik.filter((h) => !cikar.has(h.hesapId) && !degisen.some((x) => x.hesap.id === h.hesapId)).map((h) => ({ ...h, hesap: hesaplar.find((x) => x.id === h.hesapId)! }));
    const kalan = [...dokunulmayan, ...degisen.filter((x) => !cikar.has(x.hesap.id))];
    const videoDegisti = videoId !== p.videoId;
    const taslaktanCikiyor = p.durum === "taslak" && y.gonder === true;

    // Dokunulmayan bir hesaptaki sorun (izni düşmüş, kaldırılmış) saati ya da başka hesabın metnini düzeltmeyi engellemez.
    const dokunulmadi = new Set(videoDegisti || taslaktanCikiyor ? [] : dokunulmayan.map((h) => h.hesapId));
    let d = denetle(video, kalan, (h) => dokunulmadi.has(h.hesap.id));
    if (baslamis && kalan.length === 0) d.hatalar = d.hatalar.filter((h) => h !== "En az bir hesap seçilmeli.");
    if (p.durum === "taslak" && !y.gonder) d = taslakIcin(d, kalan.length);
    const zaman = y.zaman !== undefined ? y.zaman : p.zaman;
    const yeniHesaplar = degisen.filter((x) => !x.eski || x.eski.durum === "iptal").map((x) => x.hesap);
    if (yeniHesaplar.length || y.zaman !== undefined || videoDegisti) {
      // Aynı video yalnızca yeni hesaplarda aranır: izin verilmiş bir tekrarın saati değişirken yeniden sorulmaz.
      const yeniler = videoDegisti ? undefined : new Set(yeniHesaplar.map((h) => h.id));
      const c = await cakismalar(tx, { videoId, hesaplar: kalan.map((x) => x.hesap), yeniler, zaman, haricId: id, tekrarIzni: y.tekrarIzni, kim }, dilim);
      d.hatalar.push(...c.hatalar);
      d.uyarilar.push(...c.uyarilar);
    }
    // Vazgeçilmiş bir hesap geri ekleniyor: video orada çıkmış olabilir.
    for (const x of degisen) {
      if (x.eski?.durum === "iptal" && izVar(x.eski.adim) && !cikar.has(x.hesap.id)) tekrarYaz(d, `${hesapBasi(x.hesap)}${GONDERILMISTI}.`, y.tekrarIzni, kim);
    }
    hataVarsaAt(d);

    const kalanHesaplar = [...kalan.map((x) => x.hesap), ...(baslamis ? hedefler.filter((h) => !DEGISEBILIR.includes(h.durum)).map((h) => hesaplar.find((x) => x.id === h.hesapId)!) : [])];
    let durum = p.durum;
    let onay: Pick<Paylasim, "onaylandi" | "onaylayan"> = { onaylandi: p.onaylandi, onaylayan: p.onaylayan };
    const reddedildi = (h: Pick<Hedef, "adim"> | undefined) => !videoDegisti && h !== undefined && retVar(h.adim);
    if (baslamis && kalan.length === 0) {
      // Çıkacak bir şey kalmadı; karar bekleyen iş olarak durmaz, geçmişe iner.
      durum = "onaylandi";
      onay.onaylandi ??= new Date();
    } else if (kim.kim === "claude") {
      const gonder = y.gonder ?? p.durum !== "taslak";
      const idler = kalanHesaplar.map((h) => h.id);
      // Geri çevrilmiş ve dokunulmamış hesap zaten sıraya girmez; diğerlerini yöneticiye bekletmesin.
      const cikacak = idler.filter((x) => !dokunulmayan.some((h) => h.hesapId === x && h.durum === "hata" && reddedildi(h)));
      const hemenCikar = !zaman || zaman.getTime() < Date.now() - GECIKME_PAYI_MS;
      if (!gonder) durum = "taslak";
      // Yöneticinin önündeki ya da geri gönderdiği paylaşım, marka kuralı ne derse desin yine ondan geçer.
      // Platformun geri çevirdiği dosyanın aynı hesaba yeniden gitmesine de yönetici karar verir.
      else if (yoneticide || (await onayGerekirMi(tx, idler)) || (await yoneticiDurdurmus(tx, videoId, cikacak))) durum = "onay_bekliyor";
      else durum = "onaylandi";
      if (durum === "onaylandi" && hemenCikar && !y.hemen && (p.durum !== "onaylandi" || y.zaman === null || yeniHesaplar.length)) {
        throw new IsKurali(zaman ? "Planlanan saat geçmiş; böyle gönderirsen hemen yayınlanır. İleri bir saat ver. Kullanıcı hemen yayınlamanı açıkça istediyse hemen: true ver." : HEMEN_MI);
      }
      onay = durum === "onaylandi" ? { onaylandi: new Date(), onaylayan: "marka_kurali" } : { onaylandi: null, onaylayan: null };
    } else if (y.gonder && p.durum !== "onaylandi") {
      durum = "onay_bekliyor";
    }
    // Saati geçmiş onaylı bir paylaşım bilerek değiştirildiyse "çok gecikti" sayılmaz, hemen çıkar.
    const simdi = new Date();
    const basladi = durum === "onaylandi" && (zaman ?? onay.onaylandi ?? simdi) <= simdi ? simdi : null;

    for (const h of hedefler.filter((h) => cikar.has(h.hesapId))) {
      const bu = eq(sema.hedefler.id, h.id);
      // Video bu hesaba gönderilmiş, orada geri çevrilmiş ya da yönetici durdurmuşsa kaydı silinmez; yoksa aynı video habersiz yeniden hazırlanabilir.
      if (izVar(h.adim) || (await yoneticiDurdurmus(tx, p.videoId, [h.hesapId]))) await tx.update(sema.hedefler).set({ durum: "iptal", asama: null, sonraki: null, guncellendi: simdi }).where(bu);
      else await tx.delete(sema.hedefler).where(bu);
    }
    for (const x of degisen) {
      if (cikar.has(x.hesap.id)) continue;
      const alanlar = { baslik: x.baslik, aciklama: x.aciklama, etiketler: x.etiketler, ayarlar: x.ayarlar };
      if (x.eski) {
        await tx
          .update(sema.hedefler)
          // İçerik değişti: yarım kalmış yükleme eski metni taşıdığı için baştan başlanır.
          .set({ ...TEMIZ_HEDEF, ...alanlar, adim: bastanAdim(x.eski.adim), basladi, guncellendi: simdi })
          .where(eq(sema.hedefler.id, x.eski.id));
      } else {
        await tx.insert(sema.hedefler).values({ id: yeniKimlik("hdf"), paylasimId: id, hesapId: x.hesap.id, platform: x.hesap.platform, basladi, ...alanlar });
      }
    }
    // Yayınlanamamış bir hesap, yalnızca saat ya da video değişince yeniden sıraya girer.
    // Platformun geri çevirdiği dosyayı Claude yalnızca saat değiştirerek yeniden gönderemez.
    const siraya = dokunulmayan.filter((h) => h.durum === "bekliyor" || videoDegisti || (y.zaman !== undefined && !(kim.kim === "claude" && reddedildi(h))));
    for (const h of dokunulmayan) {
      if (kim.kim === "claude" && y.zaman !== undefined && reddedildi(h))
        d.uyarilar.push(`${hesapBasi(h.hesap)}platform bu videoyu geri çevirdi; yeni saat bu hesap için geçerli değil. Düzeltilmiş videoyla yeni bir paylaşım hazırla.`);
    }
    if (siraya.length) {
      await tx
        .update(sema.hedefler)
        .set({ ...TEMIZ_HEDEF, basladi, ...(videoDegisti ? { adim: {} } : {}), guncellendi: simdi })
        .where(
          inArray(
            sema.hedefler.id,
            siraya.map((h) => h.id),
          ),
        );
    }

    await tx
      .update(sema.paylasimlar)
      .set({
        videoId,
        zaman,
        durum,
        ...onay,
        surum: p.surum + 1,
        markaId: kalanHesaplar.find((h) => h.markaId)?.markaId ?? p.markaId,
        ...(y.ad?.trim() ? { ad: y.ad.trim().slice(0, 120) } : {}),
        ...(y.claudeNotu !== undefined ? { claudeNotu: y.claudeNotu.trim().slice(0, 1000) || null } : {}),
        ...(durum === "duzeltme" ? {} : { yoneticiNotu: null }),
        guncellendi: new Date(),
      })
      .where(eq(sema.paylasimlar.id, id));
    return d.uyarilar;
  });

  const paylasim = (await paylasimGetir(id))!;
  await olayYaz({
    ...kim,
    tur: "paylasim_degisti",
    metin: `Paylaşım güncellendi${kim.kim === "claude" && paylasim.durum === "onay_bekliyor" ? " ve onayına sunuldu" : ""}: ${paylasim.ad}`,
    paylasimId: id,
  });
  if (paylasim.durum === "onaylandi" && paylasim.hedefler.some((h) => h.durum === "bekliyor")) await yayiniBaslat(paylasim);
  return { paylasim, uyarilar };
}

/**
 * Claude videonun kapağını değiştirir. Kapak da onaylanan şeyin parçasıdır: onaylı
 * paylaşım onaya geri döner, onay bekleyenin sürümü artar; yönetici eski kapağa
 * bakıp yenisini onaylamış olmaz. Yayın sürerken kapak değişmez.
 */
export async function kapakDegistir(videoId: string, adres: string, kim: Kim): Promise<{ video: Video; onayaDonen: string[] }> {
  const donen: { id: string; ad: string }[] = [];
  const video = await kapakAdresten(videoId, adres, async (yaz) => {
    const db = await veritabani();
    await db.transaction(async (tx) => {
      const acik = await tx
        .select({ id: sema.paylasimlar.id })
        .from(sema.paylasimlar)
        .where(and(eq(sema.paylasimlar.videoId, videoId), ne(sema.paylasimlar.durum, "iptal")))
        .orderBy(asc(sema.paylasimlar.id));
      for (const { id } of acik) {
        const { p, hedefler } = await kilitle(tx, id);
        if (p.durum === "iptal") continue;
        if (hedefler.some((h) => h.durum === "yayinlaniyor")) throw new IsKurali(`Bu video şu anda yayınlanıyor ("${p.ad}"); kapağı yayın bitince değiştir.`);
        if (p.durum === "onaylandi") {
          const cikacak = hedefler.filter((h) => DEGISEBILIR.includes(h.durum)).map((h) => h.hesapId);
          if (!cikacak.length || !(await onayGerekirMi(tx, cikacak))) continue;
          await tx
            .update(sema.hedefler)
            .set({ ...TEMIZ_HEDEF, basladi: null, guncellendi: new Date() })
            .where(and(eq(sema.hedefler.paylasimId, id), eq(sema.hedefler.durum, "bekliyor")));
          donen.push({ id, ad: p.ad });
        }
        await tx
          .update(sema.paylasimlar)
          .set({ ...(p.durum === "onaylandi" ? { durum: "onay_bekliyor" as const, onaylandi: null, onaylayan: null } : {}), surum: p.surum + 1, guncellendi: new Date() })
          .where(eq(sema.paylasimlar.id, id));
      }
      await yaz(tx);
    });
  });
  for (const p of donen) await olayYaz({ ...kim, tur: "paylasim_degisti", metin: `Kapak değişti, yeniden onayına sunuldu: ${p.ad}`, paylasimId: p.id });
  return { video, onayaDonen: donen.map((p) => p.ad) };
}

/** Yalnızca yönetici. Ekranda gördüğü sürüm değişmişse onay geçmez. */
export async function paylasimOnayla(id: string, surum: number, s: { simdi?: boolean; zaman?: Date } = {}): Promise<PaylasimTam> {
  if (s.zaman) zamaniDenetle(s.zaman);
  const hesaplar = await hesaplariGetir({ kapaliDahil: true });
  const db = await veritabani();
  await db.transaction(async (tx) => {
    const { p, hedefler } = await kilitle(tx, id, surum);
    if (p.durum === "iptal") throw new IsKurali("Bu paylaşım iptal edilmiş.");
    if (p.durum === "onaylandi" && !s.simdi && !s.zaman) throw new IsKurali("Bu paylaşım zaten onaylanmış.");
    if (hedefler.some((h) => h.durum === "yayinlaniyor")) throw new IsKurali("Bu paylaşım zaten yayınlanıyor.");
    const acik = hedefler.filter((h) => DEGISEBILIR.includes(h.durum));
    const [video] = await tx.select().from(sema.videolar).where(eq(sema.videolar.id, p.videoId)).limit(1);
    hataVarsaAt(
      denetle(
        video!,
        acik.map((h) => ({ ...h, hesap: hesaplar.find((x) => x.id === h.hesapId)! })),
      ),
    );
    let zaman = s.zaman ?? p.zaman;
    if (s.simdi) zaman = new Date();
    else if (zaman && zaman.getTime() < Date.now() - GECIKME_PAYI_MS) {
      throw new IsKurali("Planlanan saat geçmiş. 'Şimdi yayınla' de ya da yeni bir saat seç.");
    }
    await tx
      .update(sema.hedefler)
      .set({ ...TEMIZ_HEDEF, basladi: null, guncellendi: new Date() })
      .where(
        inArray(
          sema.hedefler.id,
          acik.map((h) => h.id),
        ),
      );
    for (const h of acik.filter((h) => retVar(h.adim)))
      await tx
        .update(sema.hedefler)
        .set({ adim: retsiz(h.adim) })
        .where(eq(sema.hedefler.id, h.id));
    await tx
      .update(sema.paylasimlar)
      .set({
        durum: "onaylandi",
        onaylandi: new Date(),
        onaylayan: "yonetici",
        zaman,
        surum: p.surum + 1,
        yoneticiNotu: null,
        guncellendi: new Date(),
      })
      .where(eq(sema.paylasimlar.id, id));
  });
  const paylasim = (await paylasimGetir(id))!;
  await olayYaz({ kim: "yonetici", tur: "paylasim_onaylandi", metin: `Onayladın: ${paylasim.ad}`, paylasimId: id });
  await yayiniBaslat(paylasim);
  return paylasim;
}

/** Yönetici düzeltme ister; not Claude'a iletilir. Onaylanmış yayın not yazmadan da durdurulabilir. */
export async function paylasimGeriGonder(id: string, surum: number, not: string): Promise<PaylasimTam> {
  const temiz = not.trim().slice(0, 1000);
  const db = await veritabani();
  await db.transaction(async (tx) => {
    const { p, hedefler } = await kilitle(tx, id, surum);
    if (p.durum === "iptal") throw new IsKurali("Bu paylaşım iptal edilmiş.");
    if (!temiz && p.durum !== "onaylandi") throw new IsKurali("Neyin değişmesini istediğini yaz.");
    if (hedefler.some((h) => h.durum === "yayinlaniyor")) throw new IsKurali("Bu paylaşım şu anda yayınlanıyor; geri gönderilemez.");
    if (!hedefler.some((h) => DEGISEBILIR.includes(h.durum))) throw new IsKurali("Bu paylaşım yayınlanmış; geri gönderilemez.");
    await tx
      .update(sema.paylasimlar)
      .set({ durum: "duzeltme", yoneticiNotu: temiz || null, onaylandi: null, onaylayan: null, surum: p.surum + 1, guncellendi: new Date() })
      .where(eq(sema.paylasimlar.id, id));
  });
  const paylasim = (await paylasimGetir(id))!;
  await olayYaz({ kim: "yonetici", tur: "paylasim_geri_gonderildi", metin: temiz ? `Düzeltme istedin: ${paylasim.ad}. Notun: ${temiz}` : `Yayını durdurdun: ${paylasim.ad}`, paylasimId: id });
  return paylasim;
}

/**
 * Yayınlanacak ya da onaylanacak hesap kalmadıysa paylaşım karar bekleyen iş olarak
 * duramaz: bir yerde çıktıysa geçmişe iner, hiçbir yerde çıkmadıysa iptal olur.
 */
function kapanis(p: Paylasim, hedefler: Pick<Hedef, "durum">[]): Partial<Pick<Paylasim, "durum" | "onaylandi" | "yoneticiNotu">> {
  if (p.durum === "onaylandi" || p.durum === "iptal" || hedefler.some((h) => h.durum === "yayinlaniyor" || DEGISEBILIR.includes(h.durum))) return {};
  if (hedefler.every((h) => h.durum === "iptal")) return { durum: "iptal" };
  return { durum: "onaylandi", onaylandi: p.onaylandi ?? new Date(), yoneticiNotu: null };
}

/** Henüz çıkmamış hedefleri durdurur. Yayınlanmış olanlara dokunmaz. */
export async function paylasimIptal(id: string, kim: Kim, surum?: number): Promise<PaylasimTam> {
  const db = await veritabani();
  await db.transaction(async (tx) => {
    const { p, hedefler } = await kilitle(tx, id, surum);
    if (p.durum === "iptal") return;
    if (hedefler.some((h) => h.durum === "yayinlaniyor")) {
      throw new IsKurali("Yükleme başladığı için artık durdurulamaz. Bitince videoyu platformun kendisinden silebilirsin.");
    }
    const durdurulacak = hedefler.filter((h) => ["bekliyor", "hata", "elle_bekliyor"].includes(h.durum));
    const cikan = hedefler.some((h) => ["yayinda", "gelen_kutusunda", "belirsiz"].includes(h.durum));
    if (cikan && durdurulacak.length === 0) throw new IsKurali("Bu paylaşım yayınlanmış; iptal edilecek bir şey kalmadı.");
    if (durdurulacak.length) {
      await tx
        .update(sema.hedefler)
        .set({ durum: "iptal", asama: null, sonraki: null, kilit: null, kilitBitis: null, guncellendi: new Date() })
        .where(
          inArray(
            sema.hedefler.id,
            durdurulacak.map((h) => h.id),
          ),
        );
    }
    await tx
      .update(sema.paylasimlar)
      .set({
        ...(cikan
          ? kapanis(
              p,
              hedefler.filter((h) => !durdurulacak.includes(h)),
            )
          : { durum: "iptal" as const }),
        surum: p.surum + 1,
        guncellendi: new Date(),
      })
      .where(eq(sema.paylasimlar.id, id));
  });
  const paylasim = (await paylasimGetir(id))!;
  await olayYaz({ ...kim, tur: "paylasim_iptal", metin: `Paylaşım iptal edildi: ${paylasim.ad}`, paylasimId: id });
  return paylasim;
}

/* ---- Tek hedefe ait işler ---- */

/** Yayınlanmış videonun uyarısını yönetici gördü; Masa'dan kalkar. Platform yeni bir şey söylerse yeniden çıkar. */
export async function uyariyiGordum(hedefId: string): Promise<void> {
  const db = await veritabani();
  await db.update(sema.hedefler).set({ uyariGoruldu: true }).where(eq(sema.hedefler.id, hedefId));
}

async function hedefiBul(hedefId: string): Promise<string> {
  const db = await veritabani();
  const [h] = await db.select({ paylasimId: sema.hedefler.paylasimId }).from(sema.hedefler).where(eq(sema.hedefler.id, hedefId)).limit(1);
  if (!h) throw new IsKurali("Bu paylaşım hedefi bulunamadı.");
  return h.paylasimId;
}

/**
 * Başarısız hedefi yeniden dener. Sonucu belirsiz olanı yalnızca yönetici
 * yeniden deneyebilir: video çıkmış olabilir, önce hesaba bakılması gerekir.
 */
export async function hedefiYenidenDene(hedefId: string, kim: Kim): Promise<PaylasimTam> {
  const id = await hedefiBul(hedefId);
  const hesaplar = await hesaplariGetir({ kapaliDahil: true });
  const db = await veritabani();
  await db.transaction(async (tx) => {
    const { p, hedefler } = await kilitle(tx, id);
    const h = hedefler.find((x) => x.id === hedefId)!;
    if (p.durum !== "onaylandi") throw new IsKurali("Bu paylaşım onaylı değil; önce onaylanmalı.");
    if (h.durum === "belirsiz" && kim.kim !== "yonetici") {
      throw new IsKurali("Bu videonun çıkıp çıkmadığı belli değil. İkinci kez yayınlanmaması için yönetici hesaba bakıp panelden karar vermeli.");
    }
    if (h.durum !== "hata" && h.durum !== "belirsiz") throw new IsKurali("Yalnızca yayınlanamayan hesaplar yeniden denenebilir.");
    if (kim.kim === "claude") {
      if (h.hataKodu === REDDEDILDI) {
        throw new IsKurali("Platform bu videoyu alıp yayına koymadı; aynı dosya yeniden gönderilmez. Nedenini kullanıcıya söyle, düzeltilmiş videoyla yeni bir paylaşım hazırla.");
      }
      // Kural sonradan değişmiş ya da saati çoktan geçmiş olabilir; o zaman karar yöneticinindir.
      const gecikti = Date.now() - (p.zaman ?? p.onaylandi ?? p.olusturuldu).getTime() > EN_COK_GECIKME_MS;
      if ((p.onaylayan !== "yonetici" || gecikti) && (await onayGerekirMi(tx, [h.hesapId]))) {
        throw new IsKurali("Bu paylaşım habersiz yayınlanmasın diye yeniden denemeyi yönetici panelden başlatmalı.");
      }
    }
    const [video] = await tx.select().from(sema.videolar).where(eq(sema.videolar.id, p.videoId)).limit(1);
    hataVarsaAt(denetle(video!, [{ ...h, hesap: hesaplar.find((x) => x.id === h.hesapId)! }]));
    await tx
      .update(sema.hedefler)
      .set({
        ...TEMIZ_HEDEF,
        // Yönetici "çıkmamış" dediğinde eski denemenin izi silinir, yayın baştan yapılır.
        adim: h.durum === "belirsiz" ? {} : kim.kim === "yonetici" ? retsiz(h.adim) : h.adim,
        // Bilerek yeniden denendiği için "çok gecikti" kuralına takılmaz.
        basladi: new Date(),
        guncellendi: new Date(),
      })
      .where(eq(sema.hedefler.id, hedefId));
    await tx
      .update(sema.paylasimlar)
      .set({ surum: p.surum + 1, guncellendi: new Date() })
      .where(eq(sema.paylasimlar.id, id));
  });
  const paylasim = (await paylasimGetir(id))!;
  const h = paylasim.hedefler.find((x) => x.id === hedefId)!;
  await olayYaz({ ...kim, tur: "yeniden_denendi", metin: `Yeniden deneniyor: ${paylasim.ad}, ${PLATFORM_ADI[h.platform]}`, paylasimId: id, hesapId: h.hesapId });
  await yayiniBaslat(paylasim);
  return paylasim;
}

/** "Paylaştım" demeden önceki durum `adim` içinde durur; yanlışlıkla basılırsa oraya dönülür. */
const ELLE_ISARETLENEN: HedefDurumu[] = ["elle_bekliyor", "gelen_kutusunda", "belirsiz"];

export function elleIsaretlendi(h: Pick<Hedef, "durum" | "adim">): HedefDurumu | null {
  const once = ELLE_ISARETLENEN.find((d) => d === h.adim.onceki);
  return h.durum === "yayinda" && once ? once : null;
}

function gonderiAdresi(yazilan: string): string {
  try {
    const u = new URL(yazilan);
    if (u.protocol !== "https:") throw new Error();
    return u.toString().slice(0, 500);
  } catch {
    throw new IsKurali("Bağlantı https:// ile başlayan bir adres olmalı. Uygulamadaki paylaş düğmesinden kopyalayabilirsin.");
  }
}

/** Yönetici "paylaştım" der: elle paylaşılan, TikTok'ta tamamlanan ya da sonucu belirsiz kalan hedefler. Gönderinin bağlantısı sonradan da eklenebilir. */
export async function hedefiTamamla(hedefId: string, baglanti?: string): Promise<PaylasimTam> {
  const id = await hedefiBul(hedefId);
  const adres = baglanti?.trim() ? gonderiAdresi(baglanti.trim()) : null;
  const db = await veritabani();
  const yeni = await db.transaction(async (tx) => {
    const { hedefler } = await kilitle(tx, id);
    const h = hedefler.find((x) => x.id === hedefId)!;
    if (h.durum === "yayinda") {
      // Panelin kendi yayınladığı gönderinin bağlantısını platform verir; ona dokunulmaz.
      if (adres && elleIsaretlendi(h)) await tx.update(sema.hedefler).set({ baglanti: adres, guncellendi: new Date() }).where(eq(sema.hedefler.id, hedefId));
      return false;
    }
    if (!ELLE_ISARETLENEN.includes(h.durum)) throw new IsKurali("Bu hesap için işaretlenecek bir şey yok.");
    await tx
      .update(sema.hedefler)
      .set({
        durum: "yayinda",
        adim: { ...h.adim, onceki: h.durum, oncekiBitti: h.bitti?.toISOString() },
        bitti: new Date(),
        asama: null,
        sonraki: null,
        hata: null,
        hataKodu: null,
        hataTeknik: null,
        ...(adres ? { baglanti: adres } : {}),
        guncellendi: new Date(),
      })
      .where(eq(sema.hedefler.id, hedefId));
    return true;
  });
  const paylasim = (await paylasimGetir(id))!;
  const h = paylasim.hedefler.find((x) => x.id === hedefId)!;
  if (yeni) await olayYaz({ kim: "yonetici", tur: "elle_paylasildi", metin: `Paylaştığını işaretledin: ${paylasim.ad}, ${PLATFORM_ADI[h.platform]}`, paylasimId: id, hesapId: h.hesapId });
  return paylasim;
}

/** "Paylaştım"a yanlışlıkla basıldıysa hedef eski durumuna döner. */
export async function paylastimiGeriAl(hedefId: string): Promise<void> {
  const id = await hedefiBul(hedefId);
  const db = await veritabani();
  const h = await db.transaction(async (tx) => {
    const { hedefler } = await kilitle(tx, id);
    const h = hedefler.find((x) => x.id === hedefId)!;
    const once = elleIsaretlendi(h);
    if (!once) throw new IsKurali("Bu hesapta geri alınacak bir işaret yok.");
    await tx
      .update(sema.hedefler)
      // Gelen kutusundaki taslak TikTok'a yeniden sorulur: telefondan paylaşılırsa panel yine öğrensin.
      .set({
        durum: once,
        adim: { ...h.adim, onceki: undefined, oncekiBitti: undefined },
        bitti: once === "gelen_kutusunda" ? new Date(typeof h.adim.oncekiBitti === "string" ? h.adim.oncekiBitti : Date.now()) : null,
        baglanti: null,
        sonraki: once === "gelen_kutusunda" ? new Date() : null,
        guncellendi: new Date(),
      })
      .where(eq(sema.hedefler.id, hedefId));
    return h;
  });
  await olayYaz({ kim: "yonetici", tur: "isaret_geri_alindi", metin: `"Paylaştım" işaretini geri aldın: ${PLATFORM_ADI[h.platform]}`, paylasimId: id, hesapId: h.hesapId });
}

/** Yönetici bu hesaptan vazgeçer; diğer hesaplar etkilenmez. */
export async function hedeftenVazgec(hedefId: string): Promise<PaylasimTam> {
  const id = await hedefiBul(hedefId);
  const db = await veritabani();
  await db.transaction(async (tx) => {
    const { p, hedefler } = await kilitle(tx, id);
    const h = hedefler.find((x) => x.id === hedefId)!;
    if (h.durum === "yayinlaniyor") throw new IsKurali("Şu anda yükleniyor; bitmesini bekle.");
    if (h.durum === "yayinda") throw new IsKurali("Bu hesapta yayınlanmış.");
    await tx.update(sema.hedefler).set({ durum: "iptal", asama: null, sonraki: null, kilit: null, kilitBitis: null, guncellendi: new Date() }).where(eq(sema.hedefler.id, hedefId));
    const sonrasi = hedefler.map((x) => (x.id === hedefId ? { durum: "iptal" as const } : x));
    await tx
      .update(sema.paylasimlar)
      .set({ ...kapanis(p, sonrasi), surum: p.surum + 1, guncellendi: new Date() })
      .where(eq(sema.paylasimlar.id, id));
  });
  const paylasim = (await paylasimGetir(id))!;
  const h = paylasim.hedefler.find((x) => x.id === hedefId)!;
  await olayYaz({ kim: "yonetici", tur: "hesaptan_vazgecildi", metin: `Bu hesaptan vazgeçtin: ${paylasim.ad}, ${PLATFORM_ADI[h.platform]} (${h.hesap.ad})`, paylasimId: id, hesapId: h.hesapId });
  // Sürüm arttığı için eski zamanlayıcı çekilir; süren işler yenisine geçer.
  if (paylasim.durum === "onaylandi" && paylasim.hedefler.some((h) => h.durum === "bekliyor" || h.durum === "yayinlaniyor")) {
    await yayiniBaslat(paylasim);
  }
  return paylasim;
}
