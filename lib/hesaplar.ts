import { and, asc, count, eq, getTableColumns, inArray, ne, sql } from "drizzle-orm";
import { sema, veritabani } from "./db/baglanti";
import type { Hesap } from "./db/sema";
import { coz, ozet as ozetle, rastgele, SifreCozulemedi, sifrele } from "./guvenlik/sifreleme";
import { IsKurali } from "./hata";
import { hesapAdi } from "./hesap-adi";
import { yeniKimlik } from "./kimlik";
import { olayYaz } from "./olay";
import { kuraliGozdenGecir } from "./onay-kurali";
import { BAGLANTI } from "./platformlar/kayit";
import { metaAdaylari, metaJetonunuDenetle, metaJetonunuUzat, yayinIzniEksik, type JetonBilgisi } from "./platformlar/meta";
import { PlatformHatasi, type Aday, type Uygulama } from "./platformlar/ortak";
import { PLATFORM_ADI, PLATFORMLAR, uygulamasi, type Platform } from "./platformlar/tipler";
import { metaJetonuOku, metaJetonuYaz, uygulamaDurumlari, uygulamaGerekli } from "./uygulamalar";

const { erisim: _erisim, yenileme: _yenileme, ...gorunen } = getTableColumns(sema.hesaplar);

/** Ekranda ve Claude'da kullanılan hâl: içinde hiçbir anahtar yoktur. */
export type HesapGorunum = Omit<Hesap, "erisim" | "yenileme">;

const baglam = (platform: Platform, harici: string, alan: "erisim" | "yenileme") => `hesap:${platform}:${harici}:${alan}`;

/** Süresi dolmadan şu kadar önce yenilenir; uzun yüklemenin ortasında dolmasın. */
const YENILEME_PAYI_MS = 10 * 60_000;

export async function hesaplariGetir(s: { kapaliDahil?: boolean } = {}): Promise<HesapGorunum[]> {
  const db = await veritabani();
  const satirlar = await db
    .select(gorunen)
    .from(sema.hesaplar)
    .where(s.kapaliDahil ? undefined : ne(sema.hesaplar.durum, "kapali"))
    .orderBy(asc(sema.hesaplar.olusturuldu));
  return satirlar.sort((a, b) => PLATFORMLAR.indexOf(a.platform) - PLATFORMLAR.indexOf(b.platform));
}

export async function hesapGetir(id: string): Promise<HesapGorunum | null> {
  const db = await veritabani();
  const [h] = await db.select(gorunen).from(sema.hesaplar).where(eq(sema.hesaplar.id, id)).limit(1);
  return h ?? null;
}

/** Şifreli anahtarlarıyla birlikte; yalnızca platforma istek atan kod kullanır. */
export async function hesapGetirTam(id: string): Promise<Hesap | null> {
  const db = await veritabani();
  const [h] = await db.select().from(sema.hesaplar).where(eq(sema.hesaplar.id, id)).limit(1);
  return h ?? null;
}

/** İzin ekranından ya da Meta jetonundan gelen hesapları panele ekler; varsa günceller. */
export async function adaylariKaydet(secilen: { aday: Aday; markaId?: string | null }[]): Promise<HesapGorunum[]> {
  const eksikli = secilen.find(({ aday }) => yayinIzniEksik(aday.platform, aday.kapsamlar).length > 0);
  if (eksikli) {
    const eksik = yayinIzniEksik(eksikli.aday.platform, eksikli.aday.kapsamlar).join(", ");
    throw new IsKurali(`${eksikli.aday.ad} eklenemedi: Meta jetonunda ${PLATFORM_ADI[eksikli.aday.platform]} için yayın izni yok (${eksik}). Bu izinleri de işaretleyip yeni bir jeton üret.`);
  }
  const db = await veritabani();
  const sonuc: HesapGorunum[] = [];
  for (const { aday, markaId } of secilen) {
    await elleyiOtomatigeCevir(aday);
    const alanlar = {
      ad: aday.ad,
      kullaniciAdi: aday.kullaniciAdi,
      resimUrl: aday.resimUrl,
      baglantiTuru: "api" as const,
      erisim: sifrele(aday.erisim, baglam(aday.platform, aday.hariciKimlik, "erisim")),
      erisimBitis: aday.erisimBitis ? new Date(aday.erisimBitis) : null,
      yenileme: aday.yenileme ? sifrele(aday.yenileme, baglam(aday.platform, aday.hariciKimlik, "yenileme")) : null,
      yenilemeBitis: aday.yenilemeBitis ? new Date(aday.yenilemeBitis) : null,
      kapsamlar: aday.kapsamlar,
      bilgi: aday.bilgi,
      durum: "bagli" as const,
      durumNotu: null,
      sonKontrol: new Date(),
      guncellendi: new Date(),
    };
    const [h] = await db
      .insert(sema.hesaplar)
      .values({ id: yeniKimlik("hes"), platform: aday.platform, hariciKimlik: aday.hariciKimlik, markaId: markaId ?? null, ...alanlar })
      .onConflictDoUpdate({
        target: [sema.hesaplar.platform, sema.hesaplar.hariciKimlik],
        set: { ...alanlar, ...(markaId ? { markaId } : {}) },
      })
      .returning(gorunen);
    sonuc.push(h!);
    await olayYaz({ kim: "yonetici", tur: "hesap_baglandi", metin: `${PLATFORM_ADI[aday.platform]} hesabı bağlandı: ${aday.ad}`, hesapId: h!.id });
  }
  if (secilen.some((s) => s.markaId)) await kuraliGozdenGecir();
  return sonuc;
}

/**
 * Önce kullanıcı adıyla eklenmiş aynı hesap varsa kaydı otomatiğe geçer.
 * Böylece hesap iki kez görünmez, planlı paylaşımları da yerinde kalır.
 */
async function elleyiOtomatigeCevir(aday: Aday): Promise<void> {
  const db = await veritabani();
  const [kayitli] = await db
    .select({ id: sema.hesaplar.id })
    .from(sema.hesaplar)
    .where(and(eq(sema.hesaplar.platform, aday.platform), eq(sema.hesaplar.hariciKimlik, aday.hariciKimlik)))
    .limit(1);
  if (kayitli) return;
  const kucult = (s: string) => s.replace(/^@/, "").toLocaleLowerCase("tr");
  const adlar = [aday.kullaniciAdi, aday.ad].filter((a): a is string => Boolean(a)).map(kucult);
  const elle = await db
    .select({ id: sema.hesaplar.id, ad: sema.hesaplar.ad })
    .from(sema.hesaplar)
    .where(and(eq(sema.hesaplar.platform, aday.platform), eq(sema.hesaplar.baglantiTuru, "elle"), ne(sema.hesaplar.durum, "kapali")));
  const ayni = elle.find((h) => adlar.includes(kucult(h.ad)));
  if (ayni) await db.update(sema.hesaplar).set({ hariciKimlik: aday.hariciKimlik }).where(eq(sema.hesaplar.id, ayni.id));
}

/** Elle paylaşılan hesabın adından türeyen alanları */
function elleAlanlari(platform: Platform, girilen: string) {
  const ad = hesapAdi(platform, girilen);
  return { ad, kullaniciAdi: /^[\w.\-]+$/.test(ad) ? `@${ad}` : null, hariciKimlik: `elle:${ad.toLocaleLowerCase("tr")}` };
}

/** API bağlantısı olmayan hesap: yalnızca adıyla eklenir, paylaşımı yönetici elle yapar. */
export async function elleHesapEkle(y: { platform: Platform; ad: string; markaId?: string | null }): Promise<HesapGorunum> {
  const db = await veritabani();
  const { hariciKimlik, ...ad } = elleAlanlari(y.platform, y.ad);
  const bagli = (await hesaplariGetir()).find((h) => h.platform === y.platform && h.baglantiTuru === "api" && h.kullaniciAdi?.toLowerCase() === ad.kullaniciAdi?.toLowerCase());
  if (bagli && ad.kullaniciAdi) throw new IsKurali(`${ad.kullaniciAdi} zaten bağlı. Onayladığın paylaşımlar orada kendiliğinden yayınlanır, elle eklemen gerekmez.`);
  const [h] = await db
    .insert(sema.hesaplar)
    .values({ id: yeniKimlik("hes"), platform: y.platform, hariciKimlik, ...ad, markaId: y.markaId ?? null, baglantiTuru: "elle" })
    .onConflictDoUpdate({
      target: [sema.hesaplar.platform, sema.hesaplar.hariciKimlik],
      set: { ...ad, durum: "bagli", durumNotu: null, guncellendi: new Date(), ...(y.markaId ? { markaId: y.markaId } : {}) },
    })
    .returning(gorunen);
  await olayYaz({ kim: "yonetici", tur: "hesap_eklendi", metin: `${PLATFORM_ADI[y.platform]} hesabı elle paylaşım için eklendi: ${ad.ad}`, hesapId: h!.id });
  if (y.markaId) await kuraliGozdenGecir();
  return h!;
}

/** Yanlış yazılmış adı düzeltir. Bağlı hesabın adı platformdan gelir, buradan değişmez. */
export async function elleAdiniDegistir(h: HesapGorunum, girilen: string): Promise<void> {
  const y = elleAlanlari(h.platform, girilen);
  if (h.baglantiTuru !== "elle" || (y.ad === h.ad && y.hariciKimlik === h.hariciKimlik)) return;
  const db = await veritabani();
  const [ayni] = await db
    .select({ id: sema.hesaplar.id })
    .from(sema.hesaplar)
    .where(and(eq(sema.hesaplar.platform, h.platform), eq(sema.hesaplar.hariciKimlik, y.hariciKimlik), ne(sema.hesaplar.id, h.id)))
    .limit(1);
  if (ayni) throw new IsKurali("Bu adla daha önce eklenmiş bir hesap var. Hesaplar sayfasından kullanıcı adıyla yeniden ekleyebilirsin.");
  await db
    .update(sema.hesaplar)
    .set({ ...y, guncellendi: new Date() })
    .where(and(eq(sema.hesaplar.id, h.id), eq(sema.hesaplar.baglantiTuru, "elle")));
}

/** Hesabı panelden çıkarır ve anahtarlarını siler. Geçmiş paylaşımların kaydı kalır. */
export async function hesabiKapat(id: string): Promise<void> {
  const db = await veritabani();
  const [bekleyen] = await db
    .select({ sayi: count() })
    .from(sema.hedefler)
    .innerJoin(sema.paylasimlar, eq(sema.paylasimlar.id, sema.hedefler.paylasimId))
    .where(and(eq(sema.hedefler.hesapId, id), eq(sema.hedefler.durum, "yayinlaniyor")));
  if ((bekleyen?.sayi ?? 0) > 0) throw new IsKurali("Bu hesaba şu anda video yükleniyor. Yükleme bitince kaldırabilirsin.");
  const [h] = await db
    .update(sema.hesaplar)
    .set({
      durum: "kapali",
      durumNotu: null,
      erisim: null,
      erisimBitis: null,
      yenileme: null,
      yenilemeBitis: null,
      guncellendi: new Date(),
    })
    .where(eq(sema.hesaplar.id, id))
    .returning({ ad: sema.hesaplar.ad, platform: sema.hesaplar.platform });
  if (h) await olayYaz({ kim: "yonetici", tur: "hesap_kaldirildi", metin: `${PLATFORM_ADI[h.platform]} hesabı panelden kaldırıldı: ${h.ad}`, hesapId: id });
}

export async function yenidenBaglaIsaretle(hesap: Pick<Hesap, "id" | "ad" | "platform">, neden: string): Promise<void> {
  const db = await veritabani();
  const degisen = await db
    .update(sema.hesaplar)
    .set({ durum: "yeniden_bagla", durumNotu: neden, guncellendi: new Date() })
    .where(and(eq(sema.hesaplar.id, hesap.id), eq(sema.hesaplar.durum, "bagli")))
    .returning({ id: sema.hesaplar.id });
  if (degisen.length) {
    await olayYaz({ kim: "sistem", tur: "hesap_koptu", metin: `${PLATFORM_ADI[hesap.platform]} hesabının izni düştü: ${hesap.ad}`, hesapId: hesap.id });
  }
}

const ACILAMADI = "GIZLI_ANAHTAR değiştiği için bu hesabın izni açılamıyor. Hesabı yeniden bağla.";

/**
 * GIZLI_ANAHTAR değiştiyse hesaplar "bağlı" görünüp yayın saatinde düşmesin. Uygulamanın kendi
 * bilgisi de açılamıyorsa hesaba dokunulmaz: Masa zaten uyarır ve eski anahtar geri yazılırsa
 * her şey kendiliğinden düzelir.
 */
export async function acilamayanIzinleriIsaretle(): Promise<void> {
  const uygulamalar = await uygulamaDurumlari();
  const db = await veritabani();
  const bagli = await db
    .select()
    .from(sema.hesaplar)
    .where(and(eq(sema.hesaplar.baglantiTuru, "api"), eq(sema.hesaplar.durum, "bagli")));
  for (const h of bagli) {
    if (!uygulamalar[uygulamasi(h.platform)].kurulu) continue;
    try {
      if (h.erisim) coz(h.erisim, baglam(h.platform, h.hariciKimlik, "erisim"));
    } catch (hata) {
      if (!(hata instanceof SifreCozulemedi)) throw hata;
      await yenidenBaglaIsaretle(h, ACILAMADI);
    }
  }
}

/** Platforma istek atan her işin ihtiyacı: uygulama bilgisi ve hesabın geçerli anahtarı. */
export async function hesapBaglantisi(hesap: Hesap): Promise<{ uygulama: Uygulama; jeton: string }> {
  let uygulama: Uygulama | null = null;
  try {
    uygulama = await uygulamaGerekli(uygulamasi(hesap.platform));
    return { uygulama, jeton: await hesapJetonu(hesap, uygulama) };
  } catch (hata) {
    if (!(hata instanceof SifreCozulemedi)) throw hata;
    // Uygulama bilgisi açılıyor ama hesabınki açılmıyorsa hesap eski anahtarla kalmıştır.
    throw uygulama ? new PlatformHatasi(ACILAMADI, { kod: "anahtar_degismis", yenidenBagla: true }) : new PlatformHatasi(hata.message, { kod: "anahtar_degismis", kalici: true });
  }
}

/** Platform "oturum geçersiz" dedi: bir sonraki kullanımda önce yenilensin. */
export async function jetonuEskit(hesapId: string): Promise<void> {
  const db = await veritabani();
  await db
    .update(sema.hesaplar)
    .set({ erisimBitis: new Date(0) })
    .where(eq(sema.hesaplar.id, hesapId));
}

const dolacakMi = (bitis: Date | null) => bitis !== null && bitis.getTime() < Date.now() + YENILEME_PAYI_MS;

/**
 * Hesabın geçerli anahtarını verir, süresi dolmak üzereyse yeniler.
 * Satır kilitlenir: iki yayın aynı anda yenilemeye kalkarsa TikTok'un her
 * yenilemede değişen anahtarı kaybolurdu.
 */
export async function hesapJetonu(hesap: Hesap, uygulama: Uygulama): Promise<string> {
  const yenile = BAGLANTI[hesap.platform]?.yenile;
  const oku = (h: Pick<Hesap, "platform" | "hariciKimlik" | "erisim">) => {
    if (!h.erisim) throw new PlatformHatasi(`${PLATFORM_ADI[h.platform]} hesabını yeniden bağla.`, { kod: "jeton_yok", yenidenBagla: true });
    return coz(h.erisim, baglam(h.platform, h.hariciKimlik, "erisim"));
  };
  if (!dolacakMi(hesap.erisimBitis)) return oku(hesap);
  if (!yenile) {
    // Meta jetonunu günlük tur yeniler; gerçekten dolana kadar eldeki kullanılır.
    if (hesap.erisimBitis!.getTime() > Date.now()) return oku(hesap);
    throw new PlatformHatasi("Meta jetonunun süresi dolmuş. Kurulum ekranına yeni bir jeton yapıştır.", { kod: "jeton_doldu", yenidenBagla: true });
  }

  const db = await veritabani();
  return db.transaction(async (tx) => {
    const [guncel] = await tx.select().from(sema.hesaplar).where(eq(sema.hesaplar.id, hesap.id)).for("update");
    if (!guncel) throw new PlatformHatasi("Hesap panelde bulunamadı.", { kod: "hesap_yok", kalici: true });
    if (!dolacakMi(guncel.erisimBitis)) return oku(guncel);
    const eskiYenileme = guncel.yenileme ? coz(guncel.yenileme, baglam(guncel.platform, guncel.hariciKimlik, "yenileme")) : null;
    const yeni = await yenile(uygulama, { erisim: oku(guncel), yenileme: eskiYenileme });
    await tx
      .update(sema.hesaplar)
      .set({
        erisim: sifrele(yeni.erisim, baglam(guncel.platform, guncel.hariciKimlik, "erisim")),
        erisimBitis: yeni.erisimBitis,
        ...(yeni.yenileme ? { yenileme: sifrele(yeni.yenileme, baglam(guncel.platform, guncel.hariciKimlik, "yenileme")) } : {}),
        ...(yeni.yenilemeBitis !== undefined ? { yenilemeBitis: yeni.yenilemeBitis } : {}),
        guncellendi: new Date(),
      })
      .where(eq(sema.hesaplar.id, guncel.id));
    return yeni.erisim;
  });
}

/* ---- Meta: tek jetonla bütün hesaplar ---- */

export type MetaListesi = { adaylar: Aday[]; bilgi: JetonBilgisi };

/** Yapıştırılan jetonu denetler, saklar ve panelde zaten ekli Meta hesaplarının anahtarını tazeler. */
export async function metaJetonuKaydet(jeton: string): Promise<MetaListesi> {
  const temiz = jeton.replace(/\s+/g, "");
  if (!temiz) throw new IsKurali("Jetonu yapıştır.");
  const uygulama = await uygulamaGerekli("meta");
  return metaJetonunuIsle(uygulama, temiz, await metaJetonunuDenetle(uygulama, temiz));
}

/** Süreli jetonu 60 günlüğe çevirir, saklar ve ekli hesapların anahtarını tazeler. */
async function metaJetonunuIsle(uygulama: Uygulama, eldeki: string, eldekiBilgi: JetonBilgisi): Promise<MetaListesi> {
  let jeton = eldeki;
  let bilgi = eldekiBilgi;
  if (bilgi.bitis) {
    try {
      jeton = await metaJetonunuUzat(uygulama, eldeki);
      bilgi = await metaJetonunuDenetle(uygulama, jeton);
    } catch (hata) {
      // Uzatılamazsa eldeki jeton süresi dolana kadar iş görür; ekranda bitişi yazar.
      console.error("Meta jetonu uzatılamadı:", hata instanceof Error ? hata.message : hata);
      jeton = eldeki;
      bilgi = eldekiBilgi;
    }
  }
  const adaylar = await metaAdaylari(uygulama, jeton, bilgi);
  await metaJetonuYaz(jeton, bilgi.bitis, bilgi.eksik);
  await tazele(adaylar);
  return { adaylar, bilgi };
}

const META_YENILEME_PAYI_MS = 20 * 86_400_000;

/** Günlük tur: süresi yaklaşan Meta jetonunu kendiliğinden yeniler. */
export async function metaJetonunuTazele(): Promise<void> {
  const meta = (await uygulamaDurumlari()).meta;
  if (!meta.jetonVar || !meta.jetonBitis || meta.jetonBitis.getTime() > Date.now() + META_YENILEME_PAYI_MS) return;
  const uygulama = await uygulamaGerekli("meta");
  const jeton = (await metaJetonuOku())!;
  await metaJetonunuIsle(uygulama, jeton, await metaJetonunuDenetle(uygulama, jeton));
}

/** Kayıtlı jetonla ulaşılabilen hesapları yeniden listeler. */
export async function metaHesaplariniBul(): Promise<MetaListesi> {
  const uygulama = await uygulamaGerekli("meta");
  const jeton = await metaJetonuOku();
  if (!jeton) throw new IsKurali("Meta jetonu henüz eklenmemiş. Kurulum ekranındaki son adımda yapıştır.");
  const bilgi = await metaJetonunuDenetle(uygulama, jeton);
  const adaylar = await metaAdaylari(uygulama, jeton, bilgi);
  await tazele(adaylar);
  return { adaylar, bilgi };
}

async function tazele(adaylar: Aday[]): Promise<void> {
  if (adaylar.length === 0) return;
  const db = await veritabani();
  const ekli = await db
    .select({ platform: sema.hesaplar.platform, hariciKimlik: sema.hesaplar.hariciKimlik })
    .from(sema.hesaplar)
    .where(and(inArray(sema.hesaplar.platform, ["instagram", "facebook"]), ne(sema.hesaplar.durum, "kapali")));
  for (const a of adaylar) {
    if (!ekli.some((e) => e.platform === a.platform && e.hariciKimlik === a.hariciKimlik)) continue;
    await db
      .update(sema.hesaplar)
      .set({
        ad: a.ad,
        kullaniciAdi: a.kullaniciAdi,
        resimUrl: a.resimUrl,
        erisim: sifrele(a.erisim, baglam(a.platform, a.hariciKimlik, "erisim")),
        erisimBitis: a.erisimBitis ? new Date(a.erisimBitis) : null,
        kapsamlar: a.kapsamlar,
        durum: "bagli",
        durumNotu: null,
        sonKontrol: new Date(),
        guncellendi: new Date(),
      })
      .where(and(eq(sema.hesaplar.platform, a.platform), eq(sema.hesaplar.hariciKimlik, a.hariciKimlik)));
  }
}

/* ---- İzin ekranına gidip dönme (Google, TikTok) ---- */

const ISTEK_OMRU_DK = 20;

/** Bağlama yolculuğunu başlatır; platformun izin ekranının adresini döner. */
export async function baglamayiBaslat(platform: Platform, donus: string, markaId: string | null): Promise<string> {
  const modul = BAGLANTI[platform];
  if (!modul) throw new IsKurali(`${PLATFORM_ADI[platform]} hesapları Meta jetonuyla eklenir.`);
  const uygulama = await uygulamaGerekli(platform as "youtube" | "tiktok");
  const durum = rastgele();
  const dogrulayici = rastgele(48);
  const db = await veritabani();
  await db.insert(sema.baglantiIstekleri).values({
    ozet: ozetle(durum),
    platform,
    dogrulayici: sifrele(dogrulayici, `istek:${ozetle(durum)}`),
    yonlendirme: donus,
    markaId,
    bitis: new Date(Date.now() + ISTEK_OMRU_DK * 60_000),
  });
  return modul.yetkiAdresi({ uygulama, donus, durum, dogrulayici });
}

/** Platformdan dönüş: kodu hesaba çevirir, seçim ekranı için geçici olarak saklar. */
export async function baglamayiTamamla(platform: Platform, durum: string, kod: string): Promise<string> {
  const db = await veritabani();
  const ozet = ozetle(durum);
  // Tek kullanımlık: satır silinerek alınır, aynı dönüş ikinci kez işlenmez.
  const [istek] = await db
    .delete(sema.baglantiIstekleri)
    .where(and(eq(sema.baglantiIstekleri.ozet, ozet), eq(sema.baglantiIstekleri.platform, platform), sql`${sema.baglantiIstekleri.adaylar} is null`))
    .returning();
  if (!istek || istek.bitis.getTime() < Date.now()) {
    throw new IsKurali("Bağlama isteğinin süresi dolmuş. Hesap ekleme ekranından yeniden başla.");
  }
  const uygulama = await uygulamaGerekli(platform as "youtube" | "tiktok");
  const adaylar = await BAGLANTI[platform]!.adaylariAl({
    uygulama,
    donus: istek.yonlendirme,
    kod,
    dogrulayici: coz(istek.dogrulayici, `istek:${ozet}`),
  });
  const secim = rastgele();
  await db.insert(sema.baglantiIstekleri).values({
    ozet: ozetle(secim),
    platform,
    dogrulayici: "",
    yonlendirme: "",
    markaId: istek.markaId,
    adaylar: sifrele(JSON.stringify(adaylar), `adaylar:${ozetle(secim)}`),
    bitis: new Date(Date.now() + ISTEK_OMRU_DK * 60_000),
  });
  return secim;
}

/**
 * İzin panelde zaten ekli hesaplar için verildiyse hemen kaydedilir; yönetici bir de
 * seçim ekranını onaylamak zorunda kalmaz. Hepsi ekliyse onları, yeni hesap varsa null döner.
 */
export async function eklileriYenile(secim: string): Promise<HesapGorunum[] | null> {
  const s = await secimiOku(secim);
  if (!s) return null;
  const kayitli = await hesaplariGetir();
  const ekli = s.adaylar.filter((a) => kayitli.some((h) => h.platform === a.platform && h.hariciKimlik === a.hariciKimlik));
  const yenilenen = await adaylariKaydet(ekli.map((aday) => ({ aday })));
  if (ekli.length < s.adaylar.length) return null;
  await secimiSil(secim);
  return yenilenen;
}

/** Seçim ekranında gösterilecek hesaplar. */
export async function secimiOku(secim: string): Promise<{ adaylar: Aday[]; markaId: string | null; platform: Platform } | null> {
  const db = await veritabani();
  const ozet = ozetle(secim);
  const [s] = await db.select().from(sema.baglantiIstekleri).where(eq(sema.baglantiIstekleri.ozet, ozet)).limit(1);
  if (!s?.adaylar || s.bitis.getTime() < Date.now()) return null;
  return { adaylar: JSON.parse(coz(s.adaylar, `adaylar:${ozet}`)) as Aday[], markaId: s.markaId, platform: s.platform };
}

export async function secimiSil(secim: string): Promise<void> {
  const db = await veritabani();
  await db.delete(sema.baglantiIstekleri).where(eq(sema.baglantiIstekleri.ozet, ozetle(secim)));
}
