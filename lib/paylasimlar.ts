import { and, asc, desc, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import { ayarOku } from "./ayarlar";
import { sema, veritabani, type Islem } from "./db/baglanti";
import type { Hedef, HedefDurumu, Marka, Paylasim, Video } from "./db/sema";
import { hesaplariGetir, type HesapGorunum } from "./hesaplar";
import { IsKurali, SurumDegisti } from "./hata";
import { yeniKimlik } from "./kimlik";
import { markalariGetir } from "./markalar";
import { metinSorunlari, metniDuzenle } from "./metin";
import { olayYaz, type Kim } from "./olay";
import { genelDurum, type GenelDurum } from "./paylasim-durumu";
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
    return {
      ...p,
      video: videolar.find((v) => v.id === p.videoId)!,
      marka: markalar.find((m) => m.id === p.markaId) ?? null,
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

/** Takvimdeki yeri: planlanan saat, yoksa onaylandığı ya da oluşturulduğu an. */
const YER = sql`coalesce(${sema.paylasimlar.zaman}, ${sema.paylasimlar.onaylandi}, ${sema.paylasimlar.olusturuldu})`;

export async function paylasimlariGetir(s: { gorunum?: Gorunum; markaId?: string; hesapId?: string; videoId?: string; bas?: Date; son?: Date; sinir?: number; atla?: number }): Promise<PaylasimTam[]> {
  const db = await veritabani();
  const p = sema.paylasimlar;
  const gorunum = s.gorunum ?? "hepsi";
  const kosullar = [
    gorunum === "bekleyen" ? inArray(p.durum, ["onay_bekliyor", "duzeltme", "taslak"]) : undefined,
    gorunum === "planli" ? and(eq(p.durum, "onaylandi"), HEDEFI_VAR(["bekliyor", "yayinlaniyor"])) : undefined,
    gorunum === "senden_beklenen" ? or(and(ne(p.durum, "iptal"), HEDEFI_VAR(["elle_bekliyor", "gelen_kutusunda", "belirsiz"])), and(eq(p.durum, "onaylandi"), HEDEFI_VAR(["hata"]))) : undefined,
    gorunum === "gecmis" ? and(eq(p.durum, "onaylandi"), sql`not ${HEDEFI_VAR(["bekliyor", "yayinlaniyor"])}`) : undefined,
    s.markaId ? eq(p.markaId, s.markaId) : undefined,
    s.videoId ? eq(p.videoId, s.videoId) : undefined,
    s.hesapId ? sql`exists (select 1 from hedefler h where h.paylasim_id = ${p.id} and h.hesap_id = ${s.hesapId})` : undefined,
    s.bas ? gte(YER, s.bas) : undefined,
    s.son ? lte(YER, s.son) : undefined,
  ];
  const ileri = gorunum === "bekleyen" || gorunum === "planli";
  const satirlar = await db
    .select()
    .from(p)
    .where(and(...kosullar))
    .orderBy(
      // Onay bekleyenler taslak ve düzeltmelerden önce gelir.
      ...(gorunum === "bekleyen" ? [sql`case ${p.durum} when 'onay_bekliyor' then 0 when 'duzeltme' then 1 else 2 end`] : []),
      ileri ? asc(YER) : desc(YER),
    )
    .limit(s.sinir ?? 50)
    .offset(s.atla ?? 0);
  return tamamla(satirlar);
}

/* ---- Denetim ---- */

/** Marka kuralı: hesaplardan birinin markası onay istiyorsa paylaşımın tamamı onaya gider. */
function onayGerekliMi(hesaplar: HesapGorunum[], markalar: Marka[]): boolean {
  return hesaplar.some((h) => markalar.find((m) => m.id === h.markaId)?.onayGerekli ?? true);
}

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
  // Rehberdeki dil serbest yazılabilir; YouTube yalnızca "tr" gibi kodları kabul eder.
  const dil = /^[a-z]{2,3}$/.test(marka?.rehber.dil ?? "") ? { dil: marka!.rehber.dil } : undefined;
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

/** Yayından önce yakalanabilecek bütün sorunlar tek seferde toplanır. */
export function denetle(video: Video, hedefler: DenetlenecekHedef[]): Denetim {
  const d: Denetim = { hatalar: [], uyarilar: [] };
  if (video.durum === "yukleniyor") d.hatalar.push("Video henüz yüklenmedi.");
  else if (video.durum === "hata") d.hatalar.push(`Video kullanılamıyor: ${video.hata ?? "dosya bozuk"}`);
  else if (video.durum === "temizlendi") d.hatalar.push("Videonun dosyası depodan silinmiş. Videoyu yeniden yükle.");
  if (hedefler.length === 0) d.hatalar.push("En az bir hesap seçilmeli.");
  for (const h of hedefler) {
    const bas = `${PLATFORM_ADI[h.hesap.platform]} (${h.hesap.ad}): `;
    if (h.hesap.durum === "kapali") d.hatalar.push(`${bas}Bu hesap panelden kaldırılmış.`);
    if (h.hesap.durum === "yeniden_bagla") d.hatalar.push(`${bas}Hesabın izni düşmüş. Panelde Hesaplar sayfasından yeniden bağla.`);
    else if (h.hesap.baglantiTuru === "api") {
      const eksik = yayinIzniEksik(h.hesap.platform, h.hesap.kapsamlar);
      if (eksik.length) d.hatalar.push(`${bas}Meta jetonunda yayın izni yok (${eksik.join(", ")}). Panelde Kurulum sayfasından bu izinle yeni jeton üretilmeli.`);
    }
    for (const m of ayarSorunlari(h.hesap, h.ayarlar)) d.hatalar.push(bas + m);
    for (const s of [...metinSorunlari(h.hesap.platform, h), ...videoSorunlari(h.hesap.platform, video, h.hesap)]) {
      (s.tur === "hata" ? d.hatalar : d.uyarilar).push(bas + s.mesaj);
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

/**
 * Aynı videonun aynı hesaba ikinci kez gitmesini ve saat çakışmasını yakalar.
 * Video satırını işlem bitene kadar kilitler: aynı anda gelen iki istek birbirini
 * görmeden aynı paylaşımı iki kez açamaz.
 */
async function cakismalar(tx: Islem, y: { videoId: string; hesaplar: HesapGorunum[]; zaman: Date | null; haricId?: string; tekrarIzni?: boolean }, dilim: string): Promise<Denetim> {
  await tx.select({ id: sema.videolar.id }).from(sema.videolar).where(eq(sema.videolar.id, y.videoId)).for("no key update");
  const p = sema.paylasimlar;
  const h = sema.hedefler;
  const digerleri = await tx
    .select({ id: p.id, ad: p.ad, durum: p.durum, zaman: p.zaman, videoId: p.videoId, hesapId: h.hesapId, hedef: h.durum, bitti: h.bitti })
    .from(h)
    .innerJoin(p, eq(p.id, h.paylasimId))
    .where(
      and(
        inArray(
          h.hesapId,
          y.hesaplar.map((x) => x.id),
        ),
        ne(p.durum, "iptal"),
        ne(h.durum, "iptal"),
        y.haricId ? ne(p.id, y.haricId) : undefined,
        sql`(${p.videoId} = ${y.videoId} or ${p.zaman} between ${new Date((y.zaman?.getTime() ?? 0) - 30 * 60_000)} and ${new Date((y.zaman?.getTime() ?? 0) + 30 * 60_000)})`,
      ),
    );
  const d: Denetim = { hatalar: [], uyarilar: [] };
  for (const o of digerleri) {
    const hesap = y.hesaplar.find((x) => x.id === o.hesapId)!;
    const bas = `${PLATFORM_ADI[hesap.platform]} (${hesap.ad}): `;
    if (o.videoId === y.videoId) {
      const nerede = o.hedef === "yayinda" ? `bu video zaten yayınlandı${o.bitti ? ` (${cumledeZaman(o.bitti, dilim)})` : ""}` : "bu video için bekleyen bir paylaşım zaten var";
      (y.tekrarIzni ? d.uyarilar : d.hatalar).push(`${bas}${nerede}: "${o.ad}" (${o.id}).`);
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
};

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

  const kuralsiz = !y.taslak && !onayGerekliMi(hesaplar, markalar);
  const id = yeniKimlik("pay");
  await db.transaction(async (tx) => {
    if (hesaplar.length) {
      const c = await cakismalar(tx, { videoId: video.id, hesaplar, zaman, tekrarIzni: y.tekrarIzni }, dilim);
      d.hatalar.push(...c.hatalar);
      d.uyarilar.push(...c.uyarilar);
    }
    hataVarsaAt(d);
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
  });
  const paylasim = (await paylasimGetir(id))!;
  await olayYaz({
    ...kim,
    tur: "paylasim_hazirlandi",
    metin: `${y.taslak ? "Taslak hazırlandı" : kuralsiz ? "Marka kuralıyla onaylandı" : "Onayına sunuldu"}: ${paylasim.ad}`,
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
    if (hedefler.some((h) => h.durum === "yayinlaniyor")) throw new IsKurali("Bu paylaşım şu anda yayınlanıyor. Bitince yeniden dene.");
    const acik = hedefler.filter((h) => DEGISEBILIR.includes(h.durum));
    if (acik.length === 0 && !y.hedefler?.length) throw new IsKurali("Bu paylaşım yayınlanmış; artık değiştirilemez.");
    const baslamis = hedefler.some((h) => !DEGISEBILIR.includes(h.durum) && h.durum !== "iptal");

    const videoId = y.videoId ?? p.videoId;
    if (videoId !== p.videoId && baslamis) throw new IsKurali("Bazı hesaplarda yayınlandığı için video değiştirilemez.");
    const [video] = await tx.select().from(sema.videolar).where(eq(sema.videolar.id, videoId)).limit(1);
    if (!video) throw new IsKurali(`"${videoId}" numaralı bir video yok.`);

    const cikar = new Set(y.cikar ?? []);
    for (const hesapId of cikar) {
      const h = hedefler.find((x) => x.hesapId === hesapId);
      if (h && !DEGISEBILIR.includes(h.durum)) throw new IsKurali("Yayınlanmış bir hesap paylaşımdan çıkarılamaz.");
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

    let d = denetle(video, kalan);
    if (baslamis && kalan.length === 0) d.hatalar = d.hatalar.filter((h) => h !== "En az bir hesap seçilmeli.");
    if (p.durum === "taslak" && !y.gonder) d = taslakIcin(d, kalan.length);
    const zaman = y.zaman !== undefined ? y.zaman : p.zaman;
    const yeniHesaplar = degisen.filter((x) => !x.eski || x.eski.durum === "iptal").map((x) => x.hesap);
    if (yeniHesaplar.length || y.zaman !== undefined || y.videoId) {
      const c = await cakismalar(tx, { videoId, hesaplar: kalan.map((x) => x.hesap), zaman, haricId: id, tekrarIzni: y.tekrarIzni }, dilim);
      d.hatalar.push(...c.hatalar);
      d.uyarilar.push(...c.uyarilar);
    }
    hataVarsaAt(d);

    const kalanHesaplar = [...kalan.map((x) => x.hesap), ...(baslamis ? hedefler.filter((h) => !DEGISEBILIR.includes(h.durum)).map((h) => hesaplar.find((x) => x.id === h.hesapId)!) : [])];
    let durum = p.durum;
    let onay: Pick<Paylasim, "onaylandi" | "onaylayan"> = { onaylandi: p.onaylandi, onaylayan: p.onaylayan };
    if (kim.kim === "claude") {
      const gonder = y.gonder ?? p.durum !== "taslak";
      if (!gonder) durum = "taslak";
      // Yöneticinin geri gönderdiği paylaşım, marka kuralı ne derse desin önce ona geri gelir.
      else if (p.durum === "duzeltme" || onayGerekliMi(kalanHesaplar, markalar)) durum = "onay_bekliyor";
      else durum = "onaylandi";
      onay = durum === "onaylandi" ? { onaylandi: new Date(), onaylayan: "marka_kurali" } : { onaylandi: null, onaylayan: null };
    } else if (y.gonder && p.durum !== "onaylandi") {
      durum = "onay_bekliyor";
    }
    // Saati geçmiş onaylı bir paylaşım bilerek değiştirildiyse "çok gecikti" sayılmaz, hemen çıkar.
    const simdi = new Date();
    const basladi = durum === "onaylandi" && (zaman ?? onay.onaylandi ?? simdi) <= simdi ? simdi : null;

    if (cikar.size) {
      await tx.delete(sema.hedefler).where(and(eq(sema.hedefler.paylasimId, id), inArray(sema.hedefler.hesapId, [...cikar])));
    }
    const videoDegisti = videoId !== p.videoId;
    for (const x of degisen) {
      if (cikar.has(x.hesap.id)) continue;
      const alanlar = { baslik: x.baslik, aciklama: x.aciklama, etiketler: x.etiketler, ayarlar: x.ayarlar };
      if (x.eski) {
        await tx
          .update(sema.hedefler)
          // İçerik değişti: yarım kalmış yükleme eski metni taşıdığı için baştan başlanır.
          .set({ ...TEMIZ_HEDEF, ...alanlar, adim: {}, basladi, guncellendi: simdi })
          .where(eq(sema.hedefler.id, x.eski.id));
      } else {
        await tx.insert(sema.hedefler).values({ id: yeniKimlik("hdf"), paylasimId: id, hesapId: x.hesap.id, platform: x.hesap.platform, basladi, ...alanlar });
      }
    }
    // Yayınlanamamış bir hesap, yalnızca saat ya da video değişince yeniden sıraya girer.
    const siraya = dokunulmayan.filter((h) => h.durum === "bekliyor" || videoDegisti || y.zaman !== undefined);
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
  const [markalar, hesaplar] = await Promise.all([markalariGetir(), hesaplariGetir({ kapaliDahil: true })]);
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
          const cikacak = hedefler.filter((h) => DEGISEBILIR.includes(h.durum));
          if (
            !cikacak.length ||
            !onayGerekliMi(
              cikacak.map((h) => hesaplar.find((x) => x.id === h.hesapId)!),
              markalar,
            )
          )
            continue;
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

/** Yönetici düzeltme ister; not Claude'a iletilir. */
export async function paylasimGeriGonder(id: string, surum: number, not: string): Promise<PaylasimTam> {
  const temiz = not.trim().slice(0, 1000);
  if (!temiz) throw new IsKurali("Neyin değişmesini istediğini yaz.");
  const db = await veritabani();
  await db.transaction(async (tx) => {
    const { p, hedefler } = await kilitle(tx, id, surum);
    if (p.durum === "iptal") throw new IsKurali("Bu paylaşım iptal edilmiş.");
    if (hedefler.some((h) => h.durum === "yayinlaniyor")) throw new IsKurali("Bu paylaşım şu anda yayınlanıyor; geri gönderilemez.");
    if (!hedefler.some((h) => DEGISEBILIR.includes(h.durum))) throw new IsKurali("Bu paylaşım yayınlanmış; geri gönderilemez.");
    await tx
      .update(sema.paylasimlar)
      .set({ durum: "duzeltme", yoneticiNotu: temiz, onaylandi: null, onaylayan: null, surum: p.surum + 1, guncellendi: new Date() })
      .where(eq(sema.paylasimlar.id, id));
  });
  const paylasim = (await paylasimGetir(id))!;
  await olayYaz({ kim: "yonetici", tur: "paylasim_geri_gonderildi", metin: `Düzeltme istedin: ${paylasim.ad}. Notun: ${temiz}`, paylasimId: id });
  return paylasim;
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
      .set({ ...(cikan ? {} : { durum: "iptal" as const }), surum: p.surum + 1, guncellendi: new Date() })
      .where(eq(sema.paylasimlar.id, id));
  });
  const paylasim = (await paylasimGetir(id))!;
  await olayYaz({ ...kim, tur: "paylasim_iptal", metin: `Paylaşım iptal edildi: ${paylasim.ad}`, paylasimId: id });
  return paylasim;
}

/* ---- Tek hedefe ait işler ---- */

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
    const [video] = await tx.select().from(sema.videolar).where(eq(sema.videolar.id, p.videoId)).limit(1);
    hataVarsaAt(denetle(video!, [{ ...h, hesap: hesaplar.find((x) => x.id === h.hesapId)! }]));
    await tx
      .update(sema.hedefler)
      .set({
        ...TEMIZ_HEDEF,
        // Yönetici "çıkmamış" dediğinde eski denemenin izi silinir, yayın baştan yapılır.
        ...(h.durum === "belirsiz" ? { adim: {} } : {}),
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

/** Yönetici "paylaştım" der: elle paylaşılan, TikTok'ta tamamlanan ya da sonucu belirsiz kalan hedefler. */
export async function hedefiTamamla(hedefId: string, baglanti?: string): Promise<PaylasimTam> {
  const id = await hedefiBul(hedefId);
  let adres: string | null = null;
  if (baglanti?.trim()) {
    try {
      const u = new URL(baglanti.trim());
      if (u.protocol !== "https:") throw new Error();
      adres = u.toString().slice(0, 500);
    } catch {
      throw new IsKurali("Bağlantı https:// ile başlayan bir adres olmalı. Boş da bırakabilirsin.");
    }
  }
  const db = await veritabani();
  await db.transaction(async (tx) => {
    const { hedefler } = await kilitle(tx, id);
    const h = hedefler.find((x) => x.id === hedefId)!;
    if (h.durum === "yayinda") return;
    if (!["elle_bekliyor", "gelen_kutusunda", "belirsiz"].includes(h.durum)) throw new IsKurali("Bu hesap için işaretlenecek bir şey yok.");
    await tx
      .update(sema.hedefler)
      .set({
        durum: "yayinda",
        bitti: new Date(),
        asama: null,
        sonraki: null,
        hata: null,
        hataKodu: null,
        ...(adres ? { baglanti: adres } : {}),
        guncellendi: new Date(),
      })
      .where(eq(sema.hedefler.id, hedefId));
  });
  const paylasim = (await paylasimGetir(id))!;
  const h = paylasim.hedefler.find((x) => x.id === hedefId)!;
  await olayYaz({ kim: "yonetici", tur: "elle_paylasildi", metin: `Paylaştığını işaretledin: ${paylasim.ad}, ${PLATFORM_ADI[h.platform]}`, paylasimId: id, hesapId: h.hesapId });
  return paylasim;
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
    await tx
      .update(sema.paylasimlar)
      .set({ surum: p.surum + 1, guncellendi: new Date() })
      .where(eq(sema.paylasimlar.id, id));
  });
  const paylasim = (await paylasimGetir(id))!;
  // Sürüm arttığı için eski zamanlayıcı çekilir; süren işler yenisine geçer.
  if (paylasim.durum === "onaylandi" && paylasim.hedefler.some((h) => h.durum === "bekliyor" || h.durum === "yayinlaniyor")) {
    await yayiniBaslat(paylasim);
  }
  return paylasim;
}
