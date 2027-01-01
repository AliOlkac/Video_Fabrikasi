import { and, eq } from "drizzle-orm";
import { sema, veritabani } from "../db/baglanti";
import type { Hedef, Hesap, Paylasim, Video } from "../db/sema";
import { rastgele } from "../guvenlik/sifreleme";
import { AcikHata, hataMetni, IsKurali } from "../hata";
import { hesapBaglantisi, jetonuEskit, yenidenBaglaIsaretle } from "../hesaplar";
import { olayYaz } from "../olay";
import { EN_COK_GECIKME_MS, kaliciIz, REDDEDILDI } from "../paylasim-durumu";
import { YAYIN } from "../platformlar/kayit";
import { bekle, cikmisOlabilir, PlatformHatasi, type YayinSonucu } from "../platformlar/ortak";
import { PLATFORM_ADI } from "../platformlar/tipler";

/**
 * Tek bir hesaba tek bir videoyu yayınlar. Doğrunun kaynağı veritabanıdır:
 * zamanlayıcı kaç kez çağırırsa çağırsın, aynı anda yalnızca biri çalışır ve
 * yarım kalan iş kaldığı yerden sürer.
 *
 * Değişmez kural: bir videonun çıkıp çıkmadığı bilinmiyorsa kendiliğinden ikinci
 * kez yayınlanmaz, yöneticiye sorulur.
 */

export type Yurutme =
  /** Bu hesap için iş bitti (yayınlandı, hata aldı ya da yöneticide). */
  | { tur: "bitti" }
  | { tur: "bekle"; saniye: number }
  /** Paylaşım değişmiş ya da iptal edilmiş; bu zamanlayıcı çekilir. */
  | { tur: "yok" };

/** Çalışan işin satırı bu süre kadar kilitli kalır; her adımda uzatılır. */
const KILIT_MS = 6 * 60_000;
const EN_COK_DENEME = 4;
const denemeArasiSn = (deneme: number) => 60 * 5 ** deneme;
/** Yayından bu kadar sonra platforma "gerçekten göründü mü" diye sorulur. */
const ILK_KONTROL_MS = 10 * 60_000;

class KilitKaybedildi extends Error {}

type Alinan = { tur: "al"; paylasim: Paylasim; hedef: Hedef; hesap: Hesap; video: Video };

/** Sonuç kaydı kısa süreli bağlantı kopmalarında kaybolmasın. */
async function israrla<T>(is: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await is();
    } catch (hata) {
      if (i >= 3) throw hata;
      await bekle(500 * 3 ** i);
    }
  }
}

async function sahiplen(hedefId: string, surum: number, kilit: string): Promise<Alinan | Yurutme> {
  const db = await veritabani();
  return db.transaction(async (tx) => {
    const [ust] = await tx.select({ id: sema.hedefler.paylasimId }).from(sema.hedefler).where(eq(sema.hedefler.id, hedefId)).limit(1);
    if (!ust) return { tur: "yok" as const };
    // Önce paylaşım, sonra hedef kilitlenir: düzenleme ve iptal de aynı sırayı izler.
    const [p] = await tx.select().from(sema.paylasimlar).where(eq(sema.paylasimlar.id, ust.id)).for("update");
    const [h] = await tx.select().from(sema.hedefler).where(eq(sema.hedefler.id, hedefId)).for("update");
    if (!p || !h || p.durum !== "onaylandi" || p.surum !== surum) return { tur: "yok" as const };
    if (h.durum !== "bekliyor" && h.durum !== "yayinlaniyor") return { tur: "bitti" as const };

    const simdi = Date.now();
    const planlanan = p.zaman ?? p.onaylandi;
    const engel = Math.max(h.kilit && h.kilitBitis ? h.kilitBitis.getTime() : 0, h.sonraki?.getTime() ?? 0, h.basladi ? 0 : (p.zaman?.getTime() ?? 0));
    if (engel > simdi) return { tur: "bekle" as const, saniye: Math.ceil((engel - simdi) / 1000) + 1 };
    if (!h.basladi && planlanan && simdi - planlanan.getTime() > EN_COK_GECIKME_MS) return { tur: "yok" as const };

    const [hedef] = await tx
      .update(sema.hedefler)
      .set({
        durum: "yayinlaniyor",
        kilit,
        kilitBitis: new Date(simdi + KILIT_MS),
        sonraki: null,
        basladi: h.basladi ?? new Date(simdi),
        guncellendi: new Date(simdi),
      })
      .where(eq(sema.hedefler.id, hedefId))
      .returning();
    const [hesap] = await tx.select().from(sema.hesaplar).where(eq(sema.hesaplar.id, h.hesapId)).limit(1);
    const [video] = await tx.select().from(sema.videolar).where(eq(sema.videolar.id, p.videoId)).limit(1);
    return { tur: "al" as const, paylasim: p, hedef: hedef!, hesap: hesap!, video: video! };
  });
}

/** Kilidi hâlâ bizdeyse satırı günceller. */
async function yaz(hedefId: string, kilit: string, alanlar: Partial<typeof sema.hedefler.$inferInsert>): Promise<void> {
  const satir = await israrla(async () => {
    const db = await veritabani();
    return db
      .update(sema.hedefler)
      .set({ ...alanlar, guncellendi: new Date() })
      .where(and(eq(sema.hedefler.id, hedefId), eq(sema.hedefler.kilit, kilit)))
      .returning({ id: sema.hedefler.id });
  });
  if (satir.length === 0) throw new KilitKaybedildi();
}

const BIRAK = { kilit: null, kilitBitis: null } as const;
const HATASIZ = { hata: null, hataKodu: null, hataTeknik: null } as const;

/**
 * Hedefi en çok `sureMs` kadar yürütür. Sürede bitmezse nerede kaldığını yazar
 * ve ne zaman yeniden çağrılması gerektiğini söyler.
 */
export async function hedefiYurut(hedefId: string, surum: number, sureMs: number): Promise<Yurutme> {
  const son = Date.now() + sureMs;
  const kilit = rastgele(9);
  const alinan = await sahiplen(hedefId, surum, kilit);
  if (alinan.tur !== "al") return alinan;
  try {
    return await yayinla(alinan, kilit, son);
  } catch (hata) {
    // Kilit başkasına geçmiş: iş onda. Biraz sonra durumuna yeniden bakılır.
    if (hata instanceof KilitKaybedildi) return { tur: "bekle", saniye: 60 };
    throw hata;
  }
}

async function yayinla({ paylasim, hedef, hesap, video }: Alinan, kilit: string, son: number): Promise<Yurutme> {
  const hedefId = hedef.id;
  const yer = `${PLATFORM_ADI[hedef.platform]} (${hesap.ad})`;
  const olay = (tur: string, metin: string) => olayYaz({ kim: "sistem", tur, metin: `${metin}: ${paylasim.ad}, ${yer}`, paylasimId: paylasim.id, hesapId: hesap.id });

  let adim = hedef.adim;
  try {
    if (hesap.baglantiTuru === "elle") {
      if (hesap.durum === "kapali") throw new PlatformHatasi("Bu hesap panelden kaldırılmış.", { kod: "hesap_kapali", kalici: true });
      await yaz(hedefId, kilit, { ...BIRAK, ...HATASIZ, durum: "elle_bekliyor", asama: null });
      await olay("sira_sende", "Paylaşım sırası sende");
      return { tur: "bitti" };
    }
    if (hesap.durum === "kapali") throw new PlatformHatasi("Bu hesap panelden kaldırılmış.", { kod: "hesap_kapali", kalici: true });
    if (hesap.durum === "yeniden_bagla") {
      throw new PlatformHatasi("Hesabın izni düşmüş. Hesaplar sayfasından yeniden bağla, sonra bu paylaşımı yeniden dene.", { kod: "baglanti", kalici: true });
    }
    if (video.durum !== "hazir" || !video.dosyaUrl) {
      throw new PlatformHatasi("Videonun dosyası depoda yok. Videoyu yeniden yükleyip yeni bir paylaşım hazırla.", { kod: "dosya_yok", kalici: true });
    }
    const { uygulama, jeton } = await hesapBaglantisi(hesap);
    const sonuc = await YAYIN[hedef.platform].yayinla({
      hedef,
      hesap,
      video,
      jeton,
      uygulama,
      adim,
      kalanMs: () => son - Date.now(),
      kaydet: async (gelen, asama) => {
        // Platform modülü kaydını baştan yazsa da videonun daha önce gönderildiği unutulmaz.
        const yeni = { ...gelen, ...kaliciIz(hedef.adim) };
        await yaz(hedefId, kilit, { adim: yeni, ...(asama ? { asama } : {}), kilitBitis: new Date(Date.now() + KILIT_MS) });
        adim = yeni;
      },
    });
    return await sonucuYaz(sonuc);
  } catch (hata) {
    if (hata instanceof KilitKaybedildi) throw hata;
    return await hatayiYaz(hata);
  }

  async function sonucuYaz(sonuc: YayinSonucu): Promise<Yurutme> {
    if (sonuc.tur === "bekle") {
      await yaz(hedefId, kilit, { ...BIRAK, asama: sonuc.asama, sonraki: new Date(Date.now() + sonuc.saniye * 1000) });
      return { tur: "bekle", saniye: sonuc.saniye };
    }
    if (sonuc.tur === "belirsiz") {
      await yaz(hedefId, kilit, { ...BIRAK, durum: "belirsiz", asama: null, hata: sonuc.mesaj, hataKodu: "belirsiz" });
      await olay("belirsiz", "Sonucu senin kontrol etmen gerekiyor");
      return { tur: "bitti" };
    }
    await yaz(hedefId, kilit, {
      ...BIRAK,
      durum: sonuc.durum,
      hariciKimlik: sonuc.hariciKimlik,
      baglanti: sonuc.baglanti,
      uyari: sonuc.uyari ?? null,
      uyariGoruldu: false,
      asama: null,
      ...HATASIZ,
      bitti: new Date(),
      sonraki: new Date(Date.now() + ILK_KONTROL_MS),
    });
    await olay(sonuc.durum === "yayinda" ? "yayinlandi" : "gelen_kutusunda", sonuc.durum === "yayinda" ? "Yayınlandı" : "TikTok gelen kutuna düştü, telefondan paylaş");
    return { tur: "bitti" };
  }

  async function hatayiYaz(hata: unknown): Promise<Yurutme> {
    const bilinen = hata instanceof AcikHata;
    if (!bilinen) console.error("Yayın sırasında beklenmeyen hata:", hedefId, hata);
    const ph = hata instanceof PlatformHatasi ? hata : null;
    const mesaj = bilinen ? hataMetni(hata) : "Beklenmeyen bir sorun oldu.";
    const kod = ph?.kod ?? (bilinen ? "kural" : "beklenmeyen");
    const deneme = hedef.deneme + 1;
    const teknik = ph?.teknik ?? null;
    if (teknik) console.error("Yayın sorunu:", hedefId, hedef.platform, kod, teknik);

    if (ph?.yenidenBagla) await yenidenBaglaIsaretle(hesap, mesaj);
    if (kod === "jeton") await jetonuEskit(hesap.id);
    const kalici = ph ? ph.kalici : hata instanceof IsKurali;
    if (kalici || deneme >= EN_COK_DENEME) {
      const neden = kalici ? mesaj : `${mesaj} ${deneme} kez denendi.`;
      const ortak = { ...BIRAK, asama: null, sonraki: null, deneme, hataKodu: kod, hataTeknik: teknik };
      if (cikmisOlabilir(adim)) {
        // Video platforma gitmişti. "Yayınlanamadı" denirse yönetici aynı videoyu ikinci kez yayınlatabilir.
        const bak = "Video yine de çıkmış olabilir. Hesabına bak: video varsa 'Yayınlandı' de, yoksa yeniden dene.";
        await yaz(hedefId, kilit, { ...ortak, durum: "belirsiz", hata: `${neden} ${bak}` });
        await olay("belirsiz", "Sonucu senin kontrol etmen gerekiyor");
      } else {
        await yaz(hedefId, kilit, { ...ortak, durum: "hata", hata: neden });
        await olay("yayinlanamadi", "Yayınlanamadı");
      }
      return { tur: "bitti" };
    }
    // Süresi dolan oturum hemen yenilenip denenir, diğer sorunlarda araya zaman konur.
    const saniye = kod === "jeton" && hedef.hataKodu !== "jeton" ? 1 : Math.max(ph?.bekleSn ?? 0, denemeArasiSn(hedef.deneme));
    await yaz(hedefId, kilit, {
      ...BIRAK,
      // Platforma hiçbir şey gitmediyse yönetici beklerken hâlâ vazgeçebilsin.
      durum: Object.keys(adim).length > Object.keys(kaliciIz(adim)).length ? "yayinlaniyor" : "bekliyor",
      asama: "Yeniden denenecek",
      sonraki: new Date(Date.now() + saniye * 1000),
      deneme,
      hata: mesaj,
      hataKodu: kod,
      hataTeknik: teknik,
    });
    return { tur: "bekle", saniye };
  }
}

/**
 * Yayınlanan videoyu platforma sorar: göründü mü, reddedildi mi, kaç izlendi?
 * TikTok gelen kutusundaki taslağın paylaşılıp paylaşılmadığını da buradan öğrenir.
 */
export async function hedefiKontrolEt(hedefId: string): Promise<void> {
  const db = await veritabani();
  const [satir] = await db
    .select({ hedef: sema.hedefler, hesap: sema.hesaplar, ad: sema.paylasimlar.ad })
    .from(sema.hedefler)
    .innerJoin(sema.hesaplar, eq(sema.hesaplar.id, sema.hedefler.hesapId))
    .innerJoin(sema.paylasimlar, eq(sema.paylasimlar.id, sema.hedefler.paylasimId))
    .where(eq(sema.hedefler.id, hedefId))
    .limit(1);
  if (!satir || (satir.hedef.durum !== "yayinda" && satir.hedef.durum !== "gelen_kutusunda")) return;
  const { hedef, hesap, ad } = satir;
  const guncelle = (alanlar: Partial<typeof sema.hedefler.$inferInsert>) =>
    db
      .update(sema.hedefler)
      .set({ ...alanlar, guncellendi: new Date() })
      .where(and(eq(sema.hedefler.id, hedefId), eq(sema.hedefler.durum, hedef.durum)))
      .returning({ id: sema.hedefler.id });
  // Elle paylaşılan ya da bağlantısı kopmuş hesapta sorulacak bir yer yoktur.
  if (hesap.baglantiTuru === "elle" || hesap.durum !== "bagli") {
    await guncelle({ sonraki: null, istatistikZamani: new Date() });
    return;
  }

  const yas = Date.now() - (hedef.bitti ?? hedef.guncellendi).getTime();
  const sonra = (dakika: number) => new Date(Date.now() + dakika * 60_000);
  try {
    const { uygulama, jeton } = await hesapBaglantisi(hesap);
    const s = await YAYIN[hedef.platform].kontrolEt({ hedef, hesap, jeton, uygulama });
    const ortak = {
      ...(s.hariciKimlik ? { hariciKimlik: s.hariciKimlik } : {}),
      ...(s.baglanti ? { baglanti: s.baglanti } : {}),
      ...(s.uyari !== undefined && s.uyari !== hedef.uyari ? { uyari: s.uyari, uyariGoruldu: false } : {}),
      ...(s.istatistik ? { istatistik: { ...s.istatistik, alindi: new Date().toISOString() } } : {}),
      istatistikZamani: new Date(),
    };
    const olay = (tur: string, metin: string) =>
      olayYaz({
        kim: "sistem",
        tur,
        metin: `${metin}: ${ad}, ${PLATFORM_ADI[hedef.platform]} (${hesap.ad})`,
        paylasimId: hedef.paylasimId,
        hesapId: hesap.id,
      });
    if (s.durum === "reddedildi") {
      // Platform videoyu aldı ama yayına koymadı: yayınlanmış sayılmaz, kendiliğinden yeniden de denenmez.
      const degisen = await guncelle({
        durum: "hata",
        adim: { ...kaliciIz(hedef.adim), ret: true },
        hariciKimlik: null,
        baglanti: null,
        uyari: null,
        hata: s.uyari ?? `${PLATFORM_ADI[hedef.platform]} videoyu yayına koymadı.`,
        hataKodu: REDDEDILDI,
        hataTeknik: null,
        bitti: null,
        sonraki: null,
        istatistik: null,
        istatistikZamani: new Date(),
      });
      if (degisen.length) await olay("yayinlanamadi", "Platform videoyu yayına koymadı");
      return;
    }
    if (hedef.durum === "gelen_kutusunda") {
      if (s.durum === "yayinda") {
        const degisen = await guncelle({ ...ortak, durum: "yayinda", bitti: new Date(), sonraki: null });
        if (degisen.length) await olay("yayinlandi", "TikTok'ta paylaştın");
      } else {
        // Taslak bir hafta boyunca gitgide seyrelen aralıklarla sorulur.
        await guncelle({ ...ortak, sonraki: yas < 7 * 86_400_000 ? sonra(yas < 3_600_000 ? 15 : 6 * 60) : null });
        if (s.durum === "sorunlu" && s.uyari !== hedef.uyari) await olay("sorun", s.uyari ?? "Sorun var");
      }
      return;
    }
    await guncelle({ ...ortak, sonraki: s.durum === "bekliyor" && yas < 86_400_000 ? sonra(yas < 3_600_000 ? 15 : 120) : null });
    if (s.durum === "sorunlu" && s.uyari !== hedef.uyari) await olay("sorun", s.uyari ?? "Sorun var");
  } catch (hata) {
    if (hata instanceof PlatformHatasi && hata.yenidenBagla) await yenidenBaglaIsaretle(hesap, hata.message);
    else if (hata instanceof PlatformHatasi && hata.kod === "jeton") await jetonuEskit(hesap.id);
    else if (!(hata instanceof PlatformHatasi)) console.error("Kontrol sırasında hata:", hedefId, hata);
    // Kontrolün başarısızlığı yayını etkilemez; daha sonra yeniden sorulur.
    await guncelle({ sonraki: yas < 86_400_000 ? sonra(60) : null, istatistikZamani: new Date() });
  }
}
